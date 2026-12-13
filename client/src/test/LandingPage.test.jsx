import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "../pages/LandingPage";

const { mockUseAuth } = vi.hoisted(() => ({ mockUseAuth: vi.fn() }));

vi.mock("../context/AuthContext", () => ({ useAuth: mockUseAuth }));

function renderLanding() {
  return render(
    <MemoryRouter>
      <LandingPage />
    </MemoryRouter>,
  );
}

describe("FixTrack product landing page", () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
  });

  it("introduces the service desk and provides working public calls to action", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    const { container } = renderLanding();

    expect(screen.getByRole("heading", { name: /IT operations, under control/i })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Get started/i }).every((link) => link.getAttribute("href") === "/register")).toBe(true);
    expect(screen.getAllByRole("link", { name: /Sign in/i }).every((link) => link.getAttribute("href") === "/login")).toBe(true);
    expect(screen.getByText(/Illustrative interface/)).toBeInTheDocument();
    expect(container.firstChild).toHaveClass("bg-canvas", "text-cloud");
  });

  it("routes authenticated support agents to the agent workspace", () => {
    mockUseAuth.mockReturnValue({
      user: { role: "AGENT" },
      loading: false,
    });
    renderLanding();

    expect(screen.getByRole("link", { name: /Open workspace/i })).toHaveAttribute("href", "/agent");
    expect(screen.getByRole("link", { name: /Go to your workspace/i })).toHaveAttribute("href", "/agent");
    expect(screen.getByRole("link", { name: /Open FixTrack/i })).toHaveAttribute("href", "/agent");
  });
});
