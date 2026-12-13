import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { SlaManagementPage } from "../pages/SlaPages";
import { TicketDetailPage } from "../pages/TicketPages";

const { get, post, put, patch } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: {
      get,
      post,
      put,
      patch,
      interceptors: { response: { use: vi.fn() } },
    },
  };
});

const adminUser = { _id: "a1", name: "Morgan Admin", email: "morgan@example.com", role: "ADMIN" };

function renderWithProviders(ui, { initialEntries = ["/"] } = {}) {
  return render(
    <AuthProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </AuthProvider>,
  );
}

describe("Phase 18 SLA Management frontend workflows", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    patch.mockReset();
  });

  it("renders SLA console, updates a priority policy, and acknowledges a breach", async () => {
    const user = userEvent.setup();
    let policies = [
      {
        priority: "High",
        name: "High Priority Business SLA",
        description: "Business hours SLA",
        firstResponseMinutes: 60,
        resolutionMinutes: 480,
        warningThresholdPercent: 75,
        isActive: true,
        businessHours: {
          enabled: true,
          timezone: "UTC",
          workingDays: [1, 2, 3, 4, 5],
          startHour: 9,
          startMinute: 0,
          endHour: 17,
          endMinute: 0,
        },
        escalationRules: {
          escalateOnWarning: false,
          escalateOnBreach: true,
          warningEscalationLevel: 1,
          breachEscalationLevel: 2,
          autoAssignAdmin: null,
          notifyAdmins: true,
          notifyAssignee: true,
        },
      },
    ];
    let breaches = [
      {
        _id: "br-1",
        ticket: "t-99",
        ticketNumber: "FT-99",
        ticketTitle: "DNS degradation",
        priority: "High",
        breachType: "First Response",
        dueAt: "2026-12-13T09:00:00.000Z",
        breachedAt: "2026-12-13T09:15:00.000Z",
        overdueMinutes: 15,
        escalationTriggered: true,
        escalationLevel: 2,
        acknowledged: false,
      },
    ];

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/sla/policies") return Promise.resolve({ data: { data: { policies } } });
      if (url === "/sla/report") {
        return Promise.resolve({
          data: {
            data: {
              summary: {
                overallComplianceRate: 85.5,
                firstResponseComplianceRate: 90,
                resolutionComplianceRate: 81,
                responseMetCount: 9,
                resolutionMetCount: 8,
                activeAtRiskCount: 1,
                activePausedCount: 0,
                activeBreachedCount: 1,
                unacknowledgedBreaches: 1,
                avgFirstResponseMinutes: 22,
                avgResolutionMinutes: 190,
              },
              byPriority: [
                {
                  priority: "High",
                  total: 10,
                  responseMet: 9,
                  responseBreached: 1,
                  resolutionMet: 8,
                  resolutionBreached: 2,
                  complianceRate: 85,
                },
              ],
              atRiskTickets: [],
              breachedTickets: [],
            },
          },
        });
      }
      if (url === "/sla/breaches") {
        return Promise.resolve({
          data: { data: { breaches }, meta: { page: 1, pages: 1, total: breaches.length } },
        });
      }
      if (url === "/admin/users") {
        return Promise.resolve({ data: { data: { users: [adminUser] } } });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    put.mockImplementation((url, body) => {
      if (url === "/sla/policies/High") {
        policies = [{ ...policies[0], ...body }];
        return Promise.resolve({ data: { data: { policy: policies[0], syncedTickets: 2 } } });
      }
      return Promise.reject(new Error(`Unexpected PUT ${url}`));
    });

    patch.mockImplementation((url) => {
      if (url === "/sla/breaches/br-1/acknowledge") {
        breaches = [{ ...breaches[0], acknowledged: true }];
        return Promise.resolve({ data: { data: { breach: breaches[0] } } });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });

    renderWithProviders(<SlaManagementPage />);

    expect(await screen.findByText("85.5%")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: /SLA policies/i }));
    await user.click(await screen.findByRole("button", { name: "Edit policy" }));

    const responseInput = screen.getByLabelText("First response (min)");
    await user.clear(responseInput);
    await user.type(responseInput, "45");
    await user.click(screen.getByRole("button", { name: "Save policy" }));

    await waitFor(() =>
      expect(put).toHaveBeenCalledWith(
        "/sla/policies/High",
        expect.objectContaining({ firstResponseMinutes: 45 }),
      ),
    );

    await user.click(screen.getByRole("tab", { name: /Breach history/i }));
    expect(await screen.findByText("FT-99")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Acknowledge" })[0]);

    await waitFor(() => expect(patch).toHaveBeenCalledWith("/sla/breaches/br-1/acknowledge"));
    expect((await screen.findAllByText("Acknowledged")).length).toBeGreaterThan(0);
  });

  it("displays SLA countdown on ticket details and allows admin pause and resume", async () => {
    const user = userEvent.setup();
    let currentTicket = {
      _id: "t-1",
      ticketNumber: "FT-10",
      type: "Incident",
      title: "Email relay latency",
      description: "Outbound mail queued for 12 minutes.",
      category: "Email",
      priority: "High",
      severity: "SEV-2",
      status: "In Progress",
      createdBy: { _id: "u1", name: "Avery Member" },
      createdAt: "2026-12-13T09:00:00.000Z",
      updatedAt: "2026-12-13T09:30:00.000Z",
      slaSnapshot: {
        policyName: "High Priority Business SLA",
        businessHoursEnabled: true,
        timezone: "UTC",
        isPaused: false,
        pauseReason: "",
        overallStatus: "At Risk",
        evaluatedAt: "2026-12-13T10:00:00.000Z",
        response: { status: "Met", elapsedMs: 300000, remainingMs: 3300000 },
        resolution: {
          status: "At Risk",
          dueAt: "2099-12-13T18:00:00.000Z",
          elapsedMs: 24000000,
          remainingMs: 4800000,
        },
      },
    };

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/t-1") return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      if (url === "/tickets/t-1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/t-1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { agents: [adminUser], teams: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    patch.mockImplementation((url) => {
      if (url === "/tickets/t-1/sla/pause") {
        currentTicket = {
          ...currentTicket,
          slaSnapshot: {
            ...currentTicket.slaSnapshot,
            isPaused: true,
            pauseReason: "Awaiting ISP reply",
            overallStatus: "Paused",
            resolution: { ...currentTicket.slaSnapshot.resolution, status: "Paused", dueAt: null },
          },
        };
        return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      }
      if (url === "/tickets/t-1/sla/resume") {
        currentTicket = {
          ...currentTicket,
          slaSnapshot: {
            ...currentTicket.slaSnapshot,
            isPaused: false,
            pauseReason: "",
            overallStatus: "On Track",
            resolution: {
              ...currentTicket.slaSnapshot.resolution,
              status: "On Track",
              dueAt: "2099-12-13T19:00:00.000Z",
            },
          },
        };
        return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });

    renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/t-1"] },
    );

    expect(await screen.findByText("SLA tracking")).toBeInTheDocument();
    expect(screen.getByText(/High Priority Business SLA/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Pause SLA" }));
    await user.type(screen.getByLabelText("Pause reason"), "Awaiting ISP reply");
    await user.click(screen.getAllByRole("button", { name: "Pause SLA" })[1]);

    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith("/tickets/t-1/sla/pause", { reason: "Awaiting ISP reply" }),
    );
    expect(await screen.findByText(/Awaiting ISP reply/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Resume SLA" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/tickets/t-1/sla/resume"));
  });
});
