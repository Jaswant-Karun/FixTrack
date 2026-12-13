import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import { ChangeDetailPage } from "../pages/ChangePages";

const { get, post, patch, deleteRequest, currentUser } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  deleteRequest: vi.fn(),
  currentUser: { _id: "admin-1", role: "ADMIN", name: "Review Admin" },
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: { get, post, patch, delete: deleteRequest },
  };
});

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ user: currentUser }),
}));

let change;

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/admin/changes/change-1"]}>
        <Routes>
          <Route
            path="/admin/changes/:id"
            element={
              <ChangeDetailPage
                base="/admin/changes"
                ticketBase="/admin/tickets"
                problemBase="/admin/problems"
              />
            }
          />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("change management screens", () => {
  beforeEach(() => {
    change = {
      _id: "change-1",
      changeNumber: "CHG-1001",
      type: "Emergency",
      title: "Emergency firewall remediation",
      description: "Deploy the reviewed configuration update to the production firewall cluster.",
      businessJustification: "Apply the security fix and restore support for current clients.",
      riskAssessment: "A brief connection interruption may occur during the firewall restart.",
      impactAssessment: "External network traffic may pause for up to five minutes.",
      rollbackPlan: "Restore the last known configuration backup and restart the previous release.",
      plannedStart: "2026-12-13T08:00:00.000Z",
      plannedEnd: "2026-12-13T09:00:00.000Z",
      requestedBy: { _id: "agent-1", name: "Requesting Agent" },
      owner: { _id: "agent-1", name: "Implementation Agent" },
      approvalStatus: "Approved",
      status: "Post-Implementation Review",
      implementationBy: { _id: "agent-1", name: "Implementation Agent" },
      implementationStartedAt: "2026-12-13T08:00:00.000Z",
      implementationResult: "Successful",
      implementationDetails: "Configuration deployed and connectivity checks passed.",
      implementedAt: "2026-12-13T08:30:00.000Z",
      linkedIncidents: [],
      linkedProblems: [],
      createdAt: "2026-12-13T07:00:00.000Z",
    };
    get.mockReset();
    post.mockReset();
    patch.mockReset();
    deleteRequest.mockReset();
    get.mockImplementation((url) => {
      if (url === "/changes/change-1") {
        return Promise.resolve({ data: { data: { change: { ...change }, activity: [] } } });
      }
      if (url === "/changes/owners") return Promise.resolve({ data: { data: { owners: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockImplementation((url) => {
      if (url === "/changes/change-1/post-implementation-review") {
        change = {
          ...change,
          status: change.implementationResult,
          postImplementationReview: "Monitoring was reviewed and no additional action is required.",
          postImplementationReviewedBy: { _id: currentUser._id, name: currentUser.name },
          postImplementationReviewedAt: "2026-12-13T09:00:00.000Z",
        };
        return Promise.resolve({ data: { data: { change } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });
  });

  it("requires a separate administrator post-review before finalizing an emergency change", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Emergency change control")).toBeInTheDocument();
    expect(screen.getByText("Emergency post-implementation review required")).toBeInTheDocument();
    expect(screen.getByText(/administrator other than the implementation actor/)).toBeInTheDocument();

    const notes = screen.getByLabelText("Post-implementation review");
    fireEvent.change(notes, { target: { value: "Monitoring was reviewed and no additional action is required." } });
    await user.click(screen.getByRole("button", { name: "Complete emergency review" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith(
      "/changes/change-1/post-implementation-review",
      { notes: "Monitoring was reviewed and no additional action is required." },
    ));
    expect(await screen.findByText("Post-implementation review")).toBeInTheDocument();
    expect(await screen.findByText("Successful", { selector: "span" })).toBeInTheDocument();
  });
});
