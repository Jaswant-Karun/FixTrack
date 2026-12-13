import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import NotificationPage from "../pages/NotificationPage";

const { get, patch } = vi.hoisted(() => ({ get: vi.fn(), patch: vi.fn() }));

vi.mock("../services/api", () => ({
  default: { get, patch },
  getErrorMessage: (error) => error.message || "Request failed",
}));

const notification = {
  _id: "n1",
  title: "Ticket assigned",
  message: "A ticket was assigned to you.",
  type: "ticket_assigned",
  link: "/agent/tickets/t1",
  isRead: false,
  createdAt: "2026-12-13T10:30:00.000Z",
};

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/notifications"]}>
        <Routes>
          <Route path="/notifications" element={<NotificationPage />} />
          <Route path="/agent/tickets/:id" element={<h1>Ticket detail destination</h1>} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("notification center page", () => {
  beforeEach(() => {
    get.mockReset();
    patch.mockReset();
    get.mockResolvedValue({
      data: {
        data: { notifications: [notification], unreadCount: 1 },
        meta: { page: 1, limit: 20, total: 1, pages: 1 },
      },
    });
    patch.mockResolvedValue({ data: { success: true } });
  });

  it("filters notifications, displays timestamps, and marks individual items read", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Ticket assigned")).toBeInTheDocument();
    expect(document.querySelector("time")).toHaveAttribute("dateTime", notification.createdAt);
    await user.selectOptions(screen.getByLabelText("Read status"), "unread");
    await waitFor(() => expect(get).toHaveBeenLastCalledWith("/notifications", {
      params: { page: 1, limit: 20, status: "unread" },
    }));
    await user.click(screen.getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(patch).toHaveBeenCalledWith("/notifications/n1/read"));
  });

  it("marks a notification read before navigating to its ticket", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: /Open related ticket/i }));
    expect(await screen.findByRole("heading", { name: "Ticket detail destination" })).toBeInTheDocument();
    expect(patch).toHaveBeenCalledWith("/notifications/n1/read");
  });
});
