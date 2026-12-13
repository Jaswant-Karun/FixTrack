import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { CreateTicketPage, TicketDetailPage, TicketListPage } from "../pages/TicketPages";
import { AnalyticsPage, UserManagementPage } from "../pages/AdminPages";
import { ProfilePage } from "../pages/ProfilePage";
import { RequireAuth } from "../components/ProtectedRoutes";
import AppLayout from "../layouts/AppLayout";
import { AdminDashboard, UserDashboard } from "../pages/DashboardPages";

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
const agentUser = { _id: "g1", name: "Riley Agent", email: "riley@example.com", role: "AGENT" };

function renderWithProviders(ui, { initialEntries = ["/"] } = {}) {
  return render(
    <AuthProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </ToastProvider>
    </AuthProvider>,
  );
}

describe("ticket and admin frontend workflows", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    patch.mockReset();
    del.mockReset();
  });

  it("renders user dashboard summary counts, recent tickets, and recent activity", async () => {
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/summary") {
        return Promise.resolve({
          data: {
            data: {
              total: 3,
              open: 2,
              inProgress: 1,
              resolved: 0,
              recentActivity: [
                {
                  _id: "act1",
                  action: "created",
                  createdAt: "2026-12-10T10:00:00.000Z",
                  performedBy: { name: "Avery Member" },
                  ticket: { _id: "t1", ticketNumber: "FT-1001" },
                },
              ],
            },
          },
        });
      }
      if (url === "/tickets") {
        return Promise.resolve({
          data: {
            data: {
              tickets: [
                {
                  _id: "t1",
                  ticketNumber: "FT-1001",
                  title: "VPN drops every ten minutes",
                  category: "Network",
                  priority: "High",
                  status: "Open",
                  createdAt: "2026-12-10T10:00:00.000Z",
                  updatedAt: "2026-12-10T10:00:00.000Z",
                },
              ],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<UserDashboard />);

    expect(await screen.findByRole("heading", { name: "Welcome back, Avery Member" })).toBeInTheDocument();
    expect((await screen.findAllByText("VPN drops every ten minutes")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("FT-1001").length).toBeGreaterThan(0);
    expect(screen.getByText("Recent activity")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /New request/i })).toHaveAttribute("href", "/app/tickets/new");
  });

  it("shows a newly created ticket on the dashboard after refreshing", async () => {
    const user = userEvent.setup();
    const createdTickets = [];
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/summary") {
        return Promise.resolve({
          data: {
            data: {
              total: createdTickets.length,
              open: createdTickets.length,
              inProgress: 0,
              resolved: 0,
              recentActivity: createdTickets.map((t) => ({
                _id: `act-${t._id}`,
                action: "created",
                createdAt: t.createdAt,
                performedBy: { name: memberUser.name },
                ticket: { _id: t._id, ticketNumber: t.ticketNumber },
              })),
            },
          },
        });
      }
      if (url === "/tickets") {
        return Promise.resolve({ data: { data: { tickets: createdTickets } } });
      }
      if (url === "/assets/options") return Promise.resolve({ data: { data: { assets: [] } } });
      if (url === "/ticket-fields") return Promise.resolve({ data: { data: { fields: [] } } });
      if (url === "/knowledge/suggestions") return Promise.resolve({ data: { data: { articles: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockImplementation((url, payload) => {
      if (url === "/tickets/duplicates/check") {
        return Promise.resolve({ data: { data: { suggestions: [] } } });
      }
      if (url === "/tickets") {
        const ticket = {
          _id: "t-refresh-1",
          ticketNumber: "FT-REF1",
          ...payload,
          status: "Open",
          createdAt: "2026-12-13T10:00:00.000Z",
          updatedAt: "2026-12-13T10:00:00.000Z",
        };
        createdTickets.push(ticket);
        return Promise.resolve({ data: { data: { ticket } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });

    const firstMount = renderWithProviders(
      <Routes>
        <Route path="/app/tickets/new" element={<CreateTicketPage />} />
        <Route path="/app/tickets/:id" element={<h1>Created</h1>} />
      </Routes>,
      { initialEntries: ["/app/tickets/new"] },
    );

    await user.type(await screen.findByLabelText("Title"), "Monitor flickering on dock");
    await user.type(screen.getByLabelText("Description"), "External display flickers when connected over USB-C.");
    await user.click(screen.getByRole("button", { name: "Submit request" }));
    expect(await screen.findByRole("heading", { name: "Created" })).toBeInTheDocument();

    firstMount.unmount();
    renderWithProviders(<UserDashboard />);
    expect((await screen.findAllByText("Monitor flickering on dock")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("FT-REF1").length).toBeGreaterThan(0);
  });

  it("submits a new ticket and navigates to ticket details", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      return Promise.resolve({ data: { data: {} } });
    });
    post.mockResolvedValue({
      data: {
        data: {
          ticket: {
            _id: "t-new",
            ticketNumber: "FT-NEW1",
            title: "Printer offline on floor 3",
          },
        },
      },
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/tickets/new" element={<CreateTicketPage />} />
        <Route path="/app/tickets/:id" element={<h1>Ticket detail view</h1>} />
      </Routes>,
      { initialEntries: ["/app/tickets/new"] },
    );

    await user.type(await screen.findByLabelText("Title"), "Printer offline on floor 3");
    await user.type(
      screen.getByLabelText("Description"),
      "The shared printer shows offline for all workstations on floor 3.",
    );
    await user.selectOptions(screen.getByLabelText("Category"), "Hardware");
    await user.selectOptions(screen.getByLabelText("Requested priority"), "High");
    await user.click(screen.getByRole("button", { name: "Submit request" }));

    expect(await screen.findByRole("heading", { name: "Ticket detail view" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/tickets", {
      title: "Printer offline on floor 3",
      description: "The shared printer shows offline for all workstations on floor 3.",
      category: "Hardware",
      priority: "High",
    });
  });

  it("filters tickets without sending empty query strings", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets") {
        return Promise.resolve({
          data: { data: { tickets: [] }, meta: { page: 1, pages: 1, total: 0 } },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<TicketListPage />);

    await waitFor(() => expect(get).toHaveBeenCalledWith("/tickets", {
      params: { page: 1, limit: 10, sortBy: "updatedAt", order: "desc" },
    }));

    await user.selectOptions(screen.getByLabelText("Status"), "Open");
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/tickets", {
      params: { page: 1, limit: 10, sortBy: "updatedAt", order: "desc", status: "Open" },
    }));
  });

  it("allows adding a comment and cancelling an open ticket via confirmation dialog", async () => {
    const user = userEvent.setup();
    let status = "Open";
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/t1") {
        return Promise.resolve({
          data: {
            data: {
              ticket: {
                _id: "t1",
                ticketNumber: "FT-1001",
                title: "Cannot reach VPN",
                description: "Timeout connecting to corporate VPN gateway.",
                category: "Network",
                priority: "Medium",
                status,
                createdBy: memberUser,
                createdAt: "2026-12-10T10:00:00.000Z",
                updatedAt: "2026-12-10T10:00:00.000Z",
              },
            },
          },
        });
      }
      if (url === "/tickets/t1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/t1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockResolvedValue({ data: { data: { comment: { _id: "c1" } } } });
    del.mockImplementation(() => {
      status = "Cancelled";
      return Promise.resolve({ data: { data: { ticket: { _id: "t1", status: "Cancelled" } } } });
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
      </Routes>,
      { initialEntries: ["/app/tickets/t1"] },
    );

    expect(await screen.findByText("Cannot reach VPN")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Add a comment"), "Still happening on Wi-Fi.");
    await user.click(screen.getByRole("button", { name: /Send comment/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/tickets/t1/comments", {
      content: "Still happening on Wi-Fi.",
      visibility: "public",
    }));

    await user.click(screen.getByRole("button", { name: /Cancel ticket/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel request" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/tickets/t1"));
  });

  it("lets staff persist a published knowledge article link on a ticket", async () => {
    const user = userEvent.setup();
    const article = {
      _id: "kb1",
      title: "Restore network access",
      slug: "restore-network-access",
      summary: "Troubleshooting steps for office network access.",
      category: "Network",
    };
    let ticket = {
      _id: "t1",
      ticketNumber: "FT-1001",
      type: "Service Request",
      title: "Network access request",
      description: "The employee needs network access restored.",
      category: "Network",
      priority: "Medium",
      status: "Open",
      createdBy: memberUser,
      knowledgeArticles: [],
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    };
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/t1") return Promise.resolve({ data: { data: { ticket } } });
      if (url === "/tickets/t1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/t1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { agents: [], teams: [] } } });
      if (url === "/knowledge/articles") return Promise.resolve({ data: { data: { articles: [article] } } });
      if (url === "/knowledge/suggestions") return Promise.resolve({ data: { data: { articles: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockImplementation((url, payload) => {
      if (url === "/tickets/t1/knowledge-articles") {
        expect(payload).toEqual({ articleId: article._id });
        ticket = { ...ticket, knowledgeArticles: [article] };
        return Promise.resolve({ data: { data: { ticket } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });

    renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/t1"] },
    );

    expect(await screen.findByText("Network access request")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Link article" }));
    await user.selectOptions(await screen.findByLabelText("Published article"), article._id);
    await user.click(screen.getAllByRole("button", { name: "Link article" })[1]);

    expect(await screen.findByRole("link", { name: /Restore network access/ })).toHaveAttribute(
      "href",
      "/knowledge/articles/restore-network-access",
    );
    expect(post).toHaveBeenCalledWith("/tickets/t1/knowledge-articles", { articleId: article._id });
  });

  it("lets admins update priority, assign tickets, and promote users", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/t1") {
        return Promise.resolve({
          data: {
            data: {
              ticket: {
                _id: "t1",
                ticketNumber: "FT-1001",
                title: "Database timeout",
                description: "Slow response on reporting portal.",
                category: "Software",
                priority: "Medium",
                status: "Open",
                createdBy: memberUser,
                assignedTo: null,
                createdAt: "2026-12-10T10:00:00.000Z",
                updatedAt: "2026-12-10T10:00:00.000Z",
              },
            },
          },
        });
      }
      if (url === "/tickets/t1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/t1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") {
        return Promise.resolve({
          data: {
            data: {
              agents: [adminUser, agentUser],
              teams: [
                {
                  _id: "team1",
                  name: "Software Support",
                  isActive: true,
                  assignmentStrategy: "least_loaded",
                  members: [agentUser],
                },
              ],
            },
          },
        });
      }
      if (url === "/teams/suggestions") {
        return Promise.resolve({
          data: {
            data: {
              strategyUsed: "least_loaded",
              team: { _id: "team1", name: "Software Support" },
              recommended: {
                user: agentUser,
                reason: "0 active tickets · Software Support",
              },
            },
          },
        });
      }
      if (url === "/admin/users") {
        return Promise.resolve({
          data: {
            data: {
              users: [
                { ...adminUser, ticketCount: 0, createdAt: "2026-12-01T10:00:00.000Z" },
                { ...memberUser, ticketCount: 4, createdAt: "2026-12-02T10:00:00.000Z" },
              ],
            },
            meta: { page: 1, pages: 1, total: 2 },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    put.mockResolvedValue({ data: { data: { ticket: { _id: "t1", priority: "Critical", status: "Open" } } } });
    patch.mockResolvedValue({ data: { data: { ticket: { _id: "t1", assignedTo: agentUser, team: { _id: "team1" } }, user: { ...memberUser, role: "ADMIN" } } } });

    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/t1"] },
    );

    expect(await screen.findByText("Database timeout")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Priority"), "Critical");
    await waitFor(() => expect(put).toHaveBeenCalledWith("/tickets/t1", { priority: "Critical" }));

    await user.selectOptions(await screen.findByLabelText("Assign to team"), "team1");
    await user.click(screen.getByRole("button", { name: /Suggest/i }));
    await waitFor(() => expect(get).toHaveBeenCalledWith("/teams/suggestions", {
      params: { ticketId: "t1", teamId: "team1", category: "Software" },
    }));
    expect(await screen.findByText(/Suggested: Riley Agent/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/tickets/t1/assign", {
      assignedTo: "g1",
      team: "team1",
    }));

    unmount();
    renderWithProviders(<UserManagementPage />);
    expect((await screen.findAllByText(/4/)).length).toBeGreaterThan(0);
    const makeAdminButton = await screen.findAllByRole("button", { name: "Make administrator" });
    await user.click(makeAdminButton[0]);
    await user.click(await screen.findByRole("button", { name: "Grant access" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/admin/users/u1/role", { role: "ADMIN" }));
  });

  it("renders admin dashboard total users, critical alerts, and distributions", async () => {
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/admin/dashboard") {
        return Promise.resolve({
          data: {
            data: {
              summary: { total: 12, open: 4, inProgress: 3, resolved: 5, critical: 1, totalUsers: 8 },
              criticalAlerts: [
                {
                  _id: "crit1",
                  ticketNumber: "FT-CRIT1",
                  title: "Core router offline",
                  category: "Network",
                  status: "Open",
                  createdBy: { name: "Avery Member" },
                  assignedTo: null,
                },
              ],
              statusDistribution: [{ name: "Open", value: 4 }],
              categoryDistribution: [{ name: "Network", value: 6 }],
              workload: [],
              unassigned: 2,
              recentActivity: [],
            },
          },
        });
      }
      if (url === "/tickets") return Promise.resolve({ data: { data: { tickets: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<AdminDashboard />);

    expect(await screen.findByText("Critical issue alerts")).toBeInTheDocument();
    expect(screen.getByText("Core router offline")).toBeInTheDocument();
    expect(screen.getByText("Registered users")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
  });

  it("persists comments and formatted activity timeline across page refresh", async () => {
    const user = userEvent.setup();
    const persistedComments = [];
    const persistedActivity = [
      {
        _id: "a1",
        action: "created",
        previousValue: "",
        newValue: "FT-PERSIST",
        performedBy: memberUser,
        createdAt: "2026-12-10T10:00:00.000Z",
      },
    ];

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/t-p") {
        return Promise.resolve({
          data: {
            data: {
              ticket: {
                _id: "t-p",
                ticketNumber: "FT-PERSIST",
                title: "VPN certificate expired",
                description: "Cannot establish VPN tunnel after certificate rotation.",
                category: "Network",
                priority: "High",
                status: "Open",
                createdBy: memberUser,
                createdAt: "2026-12-10T10:00:00.000Z",
                updatedAt: "2026-12-10T10:00:00.000Z",
              },
            },
          },
        });
      }
      if (url === "/tickets/t-p/comments") return Promise.resolve({ data: { data: { comments: persistedComments } } });
      if (url === "/tickets/t-p/activity") return Promise.resolve({ data: { data: { activity: persistedActivity } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockImplementation((url, body) => {
      if (url === "/tickets/t-p/comments") {
        const created = {
          _id: "c-new",
          content: body.content,
          visibility: body.visibility,
          author: memberUser,
          createdAt: "2026-12-10T10:05:00.000Z",
        };
        persistedComments.push(created);
        persistedActivity.unshift({
          _id: "a2",
          action: "commented",
          previousValue: "",
          newValue: "Added a comment",
          performedBy: memberUser,
          createdAt: "2026-12-10T10:05:00.000Z",
        });
        return Promise.resolve({ data: { data: { comment: created } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });

    const firstView = renderWithProviders(
      <Routes>
        <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
      </Routes>,
      { initialEntries: ["/app/tickets/t-p"] },
    );

    expect(await screen.findByText("Ticket created")).toBeInTheDocument();
    expect(screen.getByText("Incident · FT-PERSIST")).toBeInTheDocument();
    expect(screen.getByText("FT-PERSIST")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Add a comment"), "Attached certificate serial number.");
    await user.click(screen.getByRole("button", { name: /Send comment/i }));
    expect(await screen.findByText("Attached certificate serial number.")).toBeInTheDocument();

    firstView.unmount();
    renderWithProviders(
      <Routes>
        <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
      </Routes>,
      { initialEntries: ["/app/tickets/t-p"] },
    );

    expect(await screen.findByText("Attached certificate serial number.")).toBeInTheDocument();
    expect(screen.getByText("Comment added")).toBeInTheDocument();
    expect(screen.getByText("Ticket created")).toBeInTheDocument();
  });

  it("shows staff-only internal notes distinctly and submits the selected visibility", async () => {
    const user = userEvent.setup();
    const privateNote = {
      _id: "c-private",
      content: "Investigating the private diagnostic log.",
      visibility: "internal",
      author: agentUser,
      createdAt: "2026-12-10T10:05:00.000Z",
    };
    const ticket = {
      _id: "t-private",
      ticketNumber: "FT-PRIVATE",
      title: "Agent diagnostics",
      description: "Support needs to inspect this issue.",
      category: "Software",
      priority: "High",
      status: "Open",
      createdBy: memberUser,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    };
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/t-private") return Promise.resolve({ data: { data: { ticket } } });
      if (url === "/tickets/t-private/comments") return Promise.resolve({ data: { data: { comments: [privateNote] } } });
      if (url === "/tickets/t-private/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { agents: [agentUser], teams: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockResolvedValue({ data: { data: { comment: privateNote } } });

    renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/t-private"] },
    );

    expect(await screen.findByText("Investigating the private diagnostic log.")).toBeInTheDocument();
    expect(screen.getByText("Internal note")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Reply visibility"), "internal");
    await user.type(screen.getByLabelText("Add a comment"), "Internal handoff details");
    await user.click(screen.getByRole("button", { name: /Add internal note/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/tickets/t-private/comments", {
      content: "Internal handoff details",
      visibility: "internal",
    }));
  });

  it("debounces search, preserves filters during pagination, shows empty search state, and clears filters", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url, config) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets") {
        const hasSearch = Boolean(config?.params?.search);
        if (hasSearch) {
          return Promise.resolve({
            data: { data: { tickets: [] }, meta: { page: 1, pages: 1, total: 0 } },
          });
        }
        return Promise.resolve({
          data: {
            data: {
              tickets: [
                {
                  _id: "t-pg-1",
                  ticketNumber: "FT-PG1",
                  title: "Paginated ticket",
                  category: "Software",
                  priority: "Medium",
                  status: "Open",
                  createdAt: "2026-12-10T10:00:00.000Z",
                  updatedAt: "2026-12-10T10:00:00.000Z",
                },
              ],
            },
            meta: { page: config?.params?.page || 1, pages: 2, total: 15 },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<TicketListPage />);

    expect((await screen.findAllByText("Paginated ticket")).length).toBeGreaterThan(0);
    expect(screen.getByText("15 tickets found")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Priority"), "High");
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/tickets", {
      params: { page: 1, limit: 10, sortBy: "updatedAt", order: "desc", priority: "High" },
    }));

    await user.click(screen.getByRole("button", { name: /Next/i }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/tickets", {
      params: { page: 2, limit: 10, sortBy: "updatedAt", order: "desc", priority: "High" },
    }));

    await user.type(screen.getByLabelText("Search tickets"), "nonexistent");
    await waitFor(() => expect(screen.getByText("No matching tickets")).toBeInTheDocument(), { timeout: 2000 });

    const clearButtons = screen.getAllByRole("button", { name: "Clear filters" });
    await user.click(clearButtons[0]);
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/tickets", {
      params: { page: 1, limit: 10, sortBy: "updatedAt", order: "desc" },
    }));
  });

  it("renders analytics charts, distinguishes unavailable average resolution time, and applies date range", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url, config) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/admin/analytics") {
        const hasRange = Boolean(config?.params?.createdFrom);
        return Promise.resolve({
          data: {
            data: {
              summary: {
                total: hasRange ? 2 : 5,
                open: 1,
                inProgress: 1,
                resolved: hasRange ? 1 : 2,
                closed: 1,
                critical: 1,
                avgResolutionHours: hasRange ? 3.2 : null,
                resolvedWithDurationCount: hasRange ? 1 : 0,
              },
              ticketsByDay: [{ date: "2026-12-10", count: 2 }],
              resolutionsByDay: hasRange ? [{ date: "2026-12-10", count: 1 }] : [],
              statuses: [{ name: "Open", value: 1 }],
              priorities: [{ name: "Critical", value: 1 }],
              categories: [{ name: "Network", value: 2 }],
              workload: [{ name: "Morgan Admin", count: 1 }],
              unassigned: 1,
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<AnalyticsPage />);

    expect(await screen.findByText("Unavailable")).toBeInTheDocument();
    expect(screen.getByText("No resolved timestamps yet")).toBeInTheDocument();
    expect(screen.getByText("Support staff workload")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Created from"), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "Apply range" }));

    expect(await screen.findByText("3.2 hrs")).toBeInTheDocument();
  });

  it("allows editing an open ticket and updating user profile", async () => {
    const user = userEvent.setup();
    let currentTitle = "Initial laptop issue";
    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/tickets/t-edit") {
        return Promise.resolve({
          data: {
            data: {
              ticket: {
                _id: "t-edit",
                ticketNumber: "FT-EDIT1",
                title: currentTitle,
                description: "Laptop trackpad intermittently freezes during work.",
                category: "Hardware",
                priority: "Medium",
                status: "Open",
                createdBy: memberUser,
                createdAt: "2026-12-10T10:00:00.000Z",
                updatedAt: "2026-12-10T10:00:00.000Z",
              },
            },
          },
        });
      }
      if (url === "/tickets/t-edit/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/t-edit/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/assets/options") return Promise.resolve({ data: { data: { assets: [] } } });
      if (url === "/ticket-fields") return Promise.resolve({ data: { data: { fields: [] } } });
      if (url === "/knowledge/suggestions") return Promise.resolve({ data: { data: { articles: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    put.mockImplementation((_url, body) => {
      currentTitle = body.title;
      return Promise.resolve({
        data: {
          data: {
            ticket: {
              _id: "t-edit",
              ticketNumber: "FT-EDIT1",
              title: body.title,
              description: body.description,
              category: body.category,
              priority: "Medium",
              status: "Open",
              createdBy: memberUser,
              createdAt: "2026-12-10T10:00:00.000Z",
              updatedAt: "2026-12-10T10:05:00.000Z",
            },
          },
        },
      });
    });
    patch.mockResolvedValue({
      data: { data: { user: { ...memberUser, name: "Avery Updated" } } },
    });

    const editMount = renderWithProviders(
      <Routes>
        <Route path="/app/tickets/:id" element={<TicketDetailPage />} />
      </Routes>,
      { initialEntries: ["/app/tickets/t-edit"] },
    );

    expect(await screen.findByRole("heading", { name: "Initial laptop issue" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Edit/i }));
    const titleInput = screen.getByLabelText("Title");
    await user.clear(titleInput);
    await user.type(titleInput, "Updated trackpad hardware issue");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(put).toHaveBeenCalledWith("/tickets/t-edit", {
      title: "Updated trackpad hardware issue",
      description: "Laptop trackpad intermittently freezes during work.",
      category: "Hardware",
    }));
    expect(await screen.findByRole("heading", { name: "Updated trackpad hardware issue" })).toBeInTheDocument();

    editMount.unmount();
    renderWithProviders(
      <Routes>
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route path="/app/profile" element={<ProfilePage />} />
            <Route path="/app/tickets" element={<h1>Tickets navigation target</h1>} />
          </Route>
        </Route>
      </Routes>,
      { initialEntries: ["/app/profile"] },
    );

    const nameInput = await screen.findByLabelText("Full name");
    await user.clear(nameInput);
    await user.type(nameInput, "Avery Updated");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/auth/profile", {
      name: "Avery Updated",
      email: "avery@example.com",
    }));

    await user.click(screen.getAllByRole("link", { name: "My tickets" })[0]);
    expect(await screen.findByRole("heading", { name: "Tickets navigation target" })).toBeInTheDocument();
  });
});
