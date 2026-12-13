import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { CreateIncidentPage, IncidentsPage } from "../pages/IncidentPages";
import { TicketDetailPage } from "../pages/TicketPages";
import { AdminDashboard } from "../pages/DashboardPages";

const { get, post, put, patch, del } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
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
      delete: del,
      interceptors: { response: { use: vi.fn() } },
    },
  };
});

const memberUser = { _id: "u1", name: "Avery Member", email: "avery@example.com", role: "USER" };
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

describe("Phase 16 Incident Management frontend workflows", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    patch.mockReset();
    del.mockReset();
  });

  it("derives severity from Impact x Urgency and submits to /incidents", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      return Promise.resolve({ data: { data: {} } });
    });
    post.mockResolvedValue({
      data: {
        data: {
          ticket: {
            _id: "inc-1",
            ticketNumber: "FT-INC1",
            severity: "SEV-1",
            priority: "Critical",
          },
        },
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/incidents/new" element={<CreateIncidentPage />} />
        <Route path="/app/tickets/:id" element={<h1>Incident created screen</h1>} />
      </Routes>,
      { initialEntries: ["/app/incidents/new"] },
    );

    await user.type(await screen.findByLabelText("Title"), "Production API gateway 503 outage");
    await user.type(screen.getByLabelText("Description"), "All customer API calls are failing with 503 upstream timeout.");
    await user.selectOptions(screen.getByLabelText("Impact"), "Critical");
    await user.selectOptions(screen.getByLabelText("Urgency"), "High");
    expect(screen.getByText("SEV-1")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Submit incident" }));
    expect(await screen.findByRole("heading", { name: "Incident created screen" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/incidents", {
      title: "Production API gateway 503 outage",
      description: "All customer API calls are failing with 503 upstream timeout.",
      category: "Hardware",
      impact: "Critical",
      urgency: "High",
      priority: "Critical",
      type: "Incident",
    });
  }, 10000);

  it("renders IncidentsPage with major incident banner and SEV-1 filter", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/incidents") {
        return Promise.resolve({
          data: {
            data: {
              tickets: [
                {
                  _id: "inc-m1",
                  ticketNumber: "FT-MAJ1",
                  title: "Core DNS outage",
                  category: "Network",
                  priority: "Critical",
                  severity: "SEV-1",
                  status: "In Progress",
                  isMajorIncident: true,
                  createdAt: "2026-12-12T10:00:00.000Z",
                  updatedAt: "2026-12-12T10:00:00.000Z",
                },
              ],
            },
            meta: { page: 1, pages: 1, total: 1 },
          },
        });
      }
      if (url === "/incidents/summary") {
        return Promise.resolve({
          data: {
            data: {
              total: 4,
              sev1Active: 1,
              escalatedActive: 1,
              majorIncidents: [
                { _id: "inc-m1", ticketNumber: "FT-MAJ1", title: "Core DNS outage", severity: "SEV-1" },
              ],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<IncidentsPage admin />);

    expect(await screen.findByText("Active major incidents")).toBeInTheDocument();
    expect(screen.getAllByText(/Core DNS outage/).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "SEV-1" }));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/incidents", {
      params: { page: 1, limit: 10, severity: "SEV-1", sortBy: "severity", order: "desc" },
    }));
  });

  it("supports admin major-incident declaration, escalation, linking, and member reopen", async () => {
    const user = userEvent.setup();
    let currentTicket = {
      _id: "inc-1",
      ticketNumber: "FT-INC1",
      type: "Incident",
      title: "Payment webhook failure",
      description: "Webhooks fail TLS handshake.",
      category: "Network",
      priority: "High",
      severity: "SEV-2",
      impact: "High",
      urgency: "Medium",
      status: "Open",
      isMajorIncident: false,
      escalationLevel: 0,
      relatedIncidents: [],
      createdBy: memberUser,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    };

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/inc-1") return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      if (url === "/tickets/inc-1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/inc-1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { agents: [adminUser], teams: [] } } });
      if (url === "/incidents") {
        return Promise.resolve({
          data: { data: { tickets: [{ _id: "inc-2", ticketNumber: "FT-INC2", title: "Secondary TLS error", severity: "SEV-3" }] } },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    patch.mockImplementation((url, body) => {
      if (url === "/tickets/inc-1/major-incident") {
        currentTicket = { ...currentTicket, isMajorIncident: body.isMajorIncident, severity: "SEV-1", priority: "Critical" };
      }
      if (url === "/tickets/inc-1/escalate") {
        currentTicket = { ...currentTicket, escalationLevel: body.escalationLevel };
      }
      return Promise.resolve({ data: { data: { ticket: currentTicket } } });
    });
    post.mockImplementation((url, body) => {
      if (url === "/tickets/inc-1/related") {
        currentTicket = { ...currentTicket, relatedIncidents: [{ _id: body.relatedTicketId, ticketNumber: "FT-INC2", title: "Secondary TLS error", severity: "SEV-3", status: "Open" }] };
        return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      }
      if (url === "/tickets/inc-1/reopen") {
        currentTicket = { ...currentTicket, status: "Open" };
        return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });

    const adminMount = renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/inc-1"] },
    );

    expect(await screen.findByText("Payment webhook failure")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Declare major incident/i }));
    await user.type(screen.getByLabelText(/Declaration note/i), "Bridge active");
    const confirmBtns = screen.getAllByRole("button", { name: /Declare major incident/i });
    await user.click(confirmBtns[confirmBtns.length - 1]);
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/tickets/inc-1/major-incident", {
      isMajorIncident: true,
      reason: "Bridge active",
    }));

    await user.selectOptions(screen.getByLabelText("Escalation tier"), "2");
    await user.type(screen.getByLabelText("Escalation reason"), "Escalating to platform engineering");
    await user.click(screen.getByRole("button", { name: /Escalate/i }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/tickets/inc-1/escalate", {
      escalationLevel: 2,
      reason: "Escalating to platform engineering",
    }));

    await user.click(screen.getByRole("button", { name: /Link related incident/i }));
    await user.selectOptions(await screen.findByLabelText("Select incident"), "inc-2");
    await user.click(screen.getByRole("button", { name: "Link incident" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/tickets/inc-1/related", { relatedTicketId: "inc-2" }));

    adminMount.unmount();

    currentTicket = { ...currentTicket, status: "Resolved" };
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/inc-1") return Promise.resolve({ data: { data: { ticket: currentTicket } } });
      if (url === "/tickets/inc-1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/inc-1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/tickets/inc-1/feedback") return Promise.resolve({ data: { data: { feedback: null } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
      </Routes>,
      { initialEntries: ["/app/tickets/inc-1"] },
    );

    await user.click(await screen.findByRole("button", { name: /Reopen incident/i }));
    await user.type(screen.getByLabelText("Reopen reason"), "Issue reappeared after patch");
    const reopenBtns = screen.getAllByRole("button", { name: "Reopen incident" });
    await user.click(reopenBtns[reopenBtns.length - 1]);
    await waitFor(() => expect(post).toHaveBeenCalledWith("/tickets/inc-1/reopen", { reason: "Issue reappeared after patch" }));
  }, 15000);

  it("displays active major incidents prominently on AdminDashboard", async () => {
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/admin/dashboard") {
        return Promise.resolve({
          data: {
            data: {
              summary: { total: 5, open: 2, inProgress: 2, resolved: 1, critical: 1, totalUsers: 4 },
              majorIncidents: [
                {
                  _id: "maj-1",
                  ticketNumber: "FT-MAJ9",
                  title: "Primary region DB failover",
                  category: "Software",
                  severity: "SEV-1",
                  majorIncidentDeclaredBy: { name: "Morgan Admin" },
                  assignedTo: { name: "Morgan Admin" },
                },
              ],
              criticalAlerts: [],
              statusDistribution: [],
              categoryDistribution: [],
              workload: [],
              unassigned: 0,
              recentActivity: [],
            },
          },
        });
      }
      if (url === "/tickets") return Promise.resolve({ data: { data: { tickets: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<AdminDashboard />);
    expect(await screen.findByText("Active major incidents (1)")).toBeInTheDocument();
    expect(screen.getByText("Primary region DB failover")).toBeInTheDocument();
  });
});
