import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import TicketFeedback from "../components/TicketFeedback";
import FeedbackPage from "../pages/FeedbackPage";

const { get, post } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: {
      get,
      post,
      put: vi.fn(),
      patch: vi.fn(),
      delete: vi.fn(),
      interceptors: { response: { use: vi.fn() } },
    },
  };
});

function renderWithProviders(ui) {
  return render(
    <ToastProvider>
      <MemoryRouter>{ui}</MemoryRouter>
    </ToastProvider>,
  );
}

function FeedbackHarness() {
  const [feedback, setFeedback] = useState(null);
  return (
    <TicketFeedback
      ticket={{ _id: "ticket-1", status: "Resolved" }}
      feedback={feedback}
      canSubmit
      onFeedbackChange={setFeedback}
    />
  );
}

describe("customer feedback pages", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  it("submits a single five-star resolution response with optional text", async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({
      data: {
        data: {
          feedback: {
            rating: 5,
            comment: "Clear and quick resolution.",
            submittedAt: "2026-03-01T10:00:00.000Z",
          },
        },
      },
    });

    renderWithProviders(<FeedbackHarness />);
    await user.click(screen.getByRole("button", { name: "Rate 5 out of 5" }));
    await user.type(screen.getByLabelText("Written feedback (optional)"), "Clear and quick resolution.");
    await user.click(screen.getByRole("button", { name: "Submit feedback" }));

    await waitFor(() => {
      expect(post).toHaveBeenCalledWith("/tickets/ticket-1/feedback", {
        rating: 5,
        comment: "Clear and quick resolution.",
      });
    });
    expect(await screen.findByText("Feedback received")).toBeInTheDocument();
    expect(screen.getByText("Clear and quick resolution.")).toBeInTheDocument();
  });

  it("shows actual admin averages and agent responses from the feedback API", async () => {
    get.mockImplementation((url) => {
      if (url === "/admin/feedback") {
        return Promise.resolve({
          data: {
            data: {
              summary: { count: 2, averageRating: 4.5 },
              distribution: [],
              trends: [],
              agentReports: [
                { agent: { _id: "agent-1", name: "Casey Agent" }, count: 2, averageRating: 4.5 },
              ],
              feedback: [
                {
                  _id: "feedback-1",
                  rating: 5,
                  comment: "Helpful support.",
                  submittedAt: "2026-03-01T10:00:00.000Z",
                  submittedBy: { name: "Taylor Member" },
                  agent: { name: "Casey Agent" },
                  ticket: { _id: "ticket-1", ticketNumber: "FT-1001", title: "VPN access restored" },
                },
              ],
            },
            meta: { page: 1, pages: 1, total: 2, limit: 20 },
          },
        });
      }
      if (url === "/admin/users") return Promise.resolve({ data: { data: { users: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<FeedbackPage />);

    expect(await screen.findAllByText("4.5 / 5")).toHaveLength(2);
    expect(screen.getByText("Casey Agent")).toBeInTheDocument();
    expect(screen.getByText("VPN access restored")).toBeInTheDocument();
    expect(screen.getByText("Helpful support.")).toBeInTheDocument();
  });

  it("does not display invented averages or agent ratings when there are no responses", async () => {
    get.mockImplementation((url) => {
      if (url === "/admin/feedback") {
        return Promise.resolve({
          data: {
            data: {
              summary: { count: 0, averageRating: null },
              distribution: [],
              trends: [],
              agentReports: [],
              feedback: [],
            },
            meta: { page: 1, pages: 1, total: 0, limit: 20 },
          },
        });
      }
      if (url === "/admin/users") return Promise.resolve({ data: { data: { users: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });

    renderWithProviders(<FeedbackPage />);

    expect(await screen.findByText("No ratings yet")).toBeInTheDocument();
    expect(screen.getByText("No agent ratings yet")).toBeInTheDocument();
    expect(screen.getByText("No feedback received")).toBeInTheDocument();
  });
});
