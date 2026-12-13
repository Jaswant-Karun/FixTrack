import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import NotFoundPage from "../pages/NotFoundPage";
import { Modal } from "../components/ui";

vi.mock("../services/api", () => ({
  default: { get: vi.fn().mockRejectedValue({ response: { status: 401 } }) },
  cleanParams: (p) => p,
  getErrorMessage: () => "Error",
}));

describe("Phase 2 UI and routing components", () => {
  it("renders the Not Found page with a link back to FixTrack", async () => {
    render(
      <AuthProvider>
        <MemoryRouter>
          <NotFoundPage />
        </MemoryRouter>
      </AuthProvider>,
    );

    expect(await screen.findByRole("heading", { name: "We couldn't find that page" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to FixTrack/i })).toHaveAttribute("href", "/");
  });

  it("renders a reusable Modal and invokes onClose when dismissed", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    render(
      <Modal title="Sample modal" onClose={onClose}>
        <p>Modal content</p>
      </Modal>,
    );

    expect(screen.getByRole("dialog", { name: "Sample modal" })).toBeInTheDocument();
    expect(screen.getByText("Modal content")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close modal" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
