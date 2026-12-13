import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AppLayout from "../layouts/AppLayout";

vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({
    user: { _id: "agent-1", name: "Support Agent", email: "agent@example.com", role: "AGENT" },
    logout: vi.fn(),
  }),
}));

vi.mock("../context/ToastContext", () => ({
  useToast: () => vi.fn(),
}));

vi.mock("../services/api", () => ({
  default: {
    get: vi.fn().mockResolvedValue({
      data: { data: { notifications: [], unreadCount: 0 } },
    }),
  },
  getErrorMessage: () => "Request failed",
}));

describe("AppLayout navigation", () => {
  it("routes an agent's brand links to the agent workspace", () => {
    render(
      <MemoryRouter initialEntries={["/agent"]}>
        <Routes>
          <Route element={<AppLayout />}>
            <Route path="/agent" element={<p>Agent workspace</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Agent workspace" })).toHaveAttribute("href", "/agent");
    expect(screen.getAllByRole("link", { name: /Fix Track/ }).map((link) => link.getAttribute("href"))).toEqual([
      "/agent",
      "/agent",
    ]);
  });
});
