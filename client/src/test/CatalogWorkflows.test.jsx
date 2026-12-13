import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { CatalogPage, CatalogRequestPage } from "../pages/CatalogPages";
import { TicketDetailPage } from "../pages/TicketPages";

const { get, post, patch } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: {
      get,
      post,
      patch,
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

describe("Phase 17 Service Request Catalog frontend workflows", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    patch.mockReset();
  });

  it("filters catalog items by category and submits a configurable service request", async () => {
    const user = userEvent.setup();
    const accessItem = {
      _id: "cat-1",
      slug: "privileged-account-access",
      title: "Elevated Account & Role Access",
      description: "Request access to internal admin consoles.",
      category: "Account access",
      defaultPriority: "High",
      approvalRequired: true,
      estimatedFulfillment: "1 business day",
      formFields: [
        { name: "targetSystem", label: "Target system", type: "text", required: true, placeholder: "e.g. AWS" },
        { name: "accessLevel", label: "Permission level", type: "select", required: true, options: ["Read Only", "Contributor"] },
      ],
    };

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: memberUser } } });
      if (url === "/catalog") return Promise.resolve({ data: { data: { items: [accessItem] } } });
      if (url === "/catalog/privileged-account-access") return Promise.resolve({ data: { data: { item: accessItem } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockResolvedValue({
      data: { data: { ticket: { _id: "sr-1", ticketNumber: "FT-SR1" } } },
    });

    const catMount = renderWithProviders(<CatalogPage />);
    expect(await screen.findByText("Elevated Account & Role Access")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Account access" }));
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/catalog", { params: { category: "Account access" } }));
    catMount.unmount();

    renderWithProviders(
      <Routes>
        <Route path="/app/catalog/:id" element={<CatalogRequestPage />} />
        <Route path="/app/tickets/:id" element={<h1>Service request submitted view</h1>} />
      </Routes>,
      { initialEntries: ["/app/catalog/privileged-account-access"] },
    );

    await user.type(await screen.findByLabelText("Target system *"), "AWS Billing");
    await user.selectOptions(screen.getByLabelText("Permission level *"), "Contributor");
    await user.click(screen.getByRole("button", { name: "Submit service request" }));

    expect(await screen.findByRole("heading", { name: "Service request submitted view" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/catalog/cat-1/requests", {
      title: "Elevated Account & Role Access",
      description: "Request access to internal admin consoles.",
      customFields: { targetSystem: "AWS Billing", accessLevel: "Contributor" },
    });
  });

  it("lets admins approve or reject pending service requests", async () => {
    const user = userEvent.setup();
    let requestTicket = {
      _id: "sr-1",
      ticketNumber: "FT-SR1",
      type: "Service Request",
      title: "Elevated Account & Role Access",
      description: "Need staging console access.",
      category: "Account Access",
      serviceCategory: "Account access",
      priority: "High",
      severity: "SEV-2",
      status: "Open",
      approvalStatus: "Pending Approval",
      customFields: { targetSystem: "AWS Billing", accessLevel: "Read Only" },
      catalogItem: {
        formFields: [
          { name: "targetSystem", label: "Target system" },
          { name: "accessLevel", label: "Permission level" },
        ],
      },
      createdBy: memberUser,
      createdAt: "2026-12-10T10:00:00.000Z",
      updatedAt: "2026-12-10T10:00:00.000Z",
    };

    get.mockImplementation((url) => {
      if (url === "/auth/me") return Promise.resolve({ data: { data: { user: adminUser } } });
      if (url === "/tickets/sr-1") return Promise.resolve({ data: { data: { ticket: requestTicket } } });
      if (url === "/tickets/sr-1/comments") return Promise.resolve({ data: { data: { comments: [] } } });
      if (url === "/tickets/sr-1/activity") return Promise.resolve({ data: { data: { activity: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { agents: [adminUser], teams: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    patch.mockImplementation((_url, body) => {
      requestTicket = { ...requestTicket, approvalStatus: body.decision, status: "In Progress", approvalNote: body.note };
      return Promise.resolve({ data: { data: { ticket: requestTicket } } });
    });

    renderWithProviders(
      <Routes>
        <Route path="/admin/tickets/:id" element={<TicketDetailPage admin />} />
      </Routes>,
      { initialEntries: ["/admin/tickets/sr-1"] },
    );

    expect(await screen.findByText("Approval decision required")).toBeInTheDocument();
    expect(screen.getByText("AWS Billing")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Decision note (required to reject)"), "Granted for 90 days");
    await user.click(screen.getByRole("button", { name: /Approve request/i }));

    await waitFor(() => expect(patch).toHaveBeenCalledWith("/service-requests/sr-1/approval", {
      decision: "Approved",
      note: "Granted for 90 days",
    }));
  });
});
