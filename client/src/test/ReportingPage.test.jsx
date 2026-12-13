import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import ReportingPage from "../pages/ReportingPage";

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: {
      get,
      post: vi.fn(),
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      interceptors: { response: { use: vi.fn() } },
    },
  };
});

const reportData = {
  summary: {
    ticketsCreated: 0,
    ticketsResolved: 0,
    activeTickets: 0,
    unassignedActiveTickets: 0,
    averageResolutionHours: null,
    slaComplianceRate: null,
    slaMeasuredOutcomes: 0,
    satisfactionResponses: 0,
    averageSatisfaction: null,
    assetsTracked: 0,
  },
  ticketVolume: [],
  resolutionPerformance: { summary: { count: 0, averageHours: null }, trend: [], byPriority: [] },
  slaCompliance: { summary: { measured: 0 }, byPriority: [] },
  priorityDistribution: [],
  categoryDistribution: [],
  teamWorkload: [],
  agentWorkload: [],
  customerSatisfaction: { summary: { count: 0, averageRating: null }, distribution: [], trend: [] },
  incidentTrends: [],
  assetInventory: { total: 0, byType: [], byStatus: [] },
  options: {
    teams: [{ _id: "team-1", name: "Network Team" }],
    agents: [{ _id: "agent-1", name: "Casey Agent", role: "AGENT" }],
    categories: ["Hardware", "Network"],
    priorities: ["Low", "Critical"],
    statuses: ["Open", "Resolved"],
    ticketTypes: ["Incident", "Service Request"],
    assetTypes: ["Laptop"],
    assetStatuses: ["Available"],
  },
};

describe("advanced reporting dashboard", () => {
  beforeEach(() => {
    get.mockReset();
    get.mockResolvedValue({ data: { data: reportData } });
  });

  it("shows clear empty states and sends selected filters to the report API", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter><ReportingPage /></MemoryRouter>
      </ToastProvider>,
    );

    expect(await screen.findByRole("heading", { name: "Advanced reports" })).toBeInTheDocument();
    expect(screen.getByText("No ticket volume")).toBeInTheDocument();
    expect(screen.getByText("No measured SLA outcomes")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Export CSV" })).toHaveLength(10);

    await user.selectOptions(screen.getByLabelText("Category"), "Network");
    await user.click(screen.getByRole("button", { name: "Generate reports" }));

    await waitFor(() => {
      expect(get).toHaveBeenLastCalledWith("/admin/reports", { params: { category: "Network" } });
    });
  });
});
