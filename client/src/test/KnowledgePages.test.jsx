import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { PublicKnowledgeLayout } from "../App";
import { KnowledgeBasePage } from "../pages/KnowledgePages";

const { mockUseAuth, mockApiGet } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockApiGet: vi.fn(),
}));

vi.mock("../context/AuthContext", () => ({
  AuthProvider: ({ children }) => children,
  useAuth: mockUseAuth,
}));

vi.mock("../services/api", () => ({
  default: { get: mockApiGet },
  getErrorMessage: (error) => error?.message || "Request failed",
}));

function renderPublicLayout() {
  return render(
    <MemoryRouter initialEntries={["/knowledge"]}>
      <Routes>
        <Route element={<PublicKnowledgeLayout />}>
          <Route path="/knowledge" element={<p>Public article content</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function renderKnowledgeBase() {
  return render(
    <MemoryRouter>
      <KnowledgeBasePage />
    </MemoryRouter>,
  );
}

describe("public knowledge base", () => {
  beforeEach(() => {
    mockUseAuth.mockReset();
    mockApiGet.mockReset();
    mockApiGet.mockImplementation((path) => Promise.resolve(
      path === "/knowledge/categories"
        ? { data: { data: { categories: [] } } }
        : { data: { data: { articles: [] }, meta: { page: 1, pages: 0, total: 0 } } },
    ));
  });

  it("keeps article browsing public and offers sign-in only as an optional link", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    renderPublicLayout();

    expect(screen.getByText("Public article content")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("shows staff links instead of sign-in for an authenticated agent", () => {
    mockUseAuth.mockReturnValue({ user: { role: "AGENT" }, loading: false });
    renderPublicLayout();

    expect(screen.getByRole("link", { name: "Workspace" })).toHaveAttribute("href", "/agent");
    expect(screen.getByRole("link", { name: "Manage articles" })).toHaveAttribute("href", "/agent/knowledge");
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("does not flash a sign-in link while restoring the session", () => {
    mockUseAuth.mockReturnValue({ user: null, loading: true });
    renderPublicLayout();

    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("explains when no published content exists and gives staff a path to publish articles", async () => {
    mockUseAuth.mockReturnValue({ user: { role: "ADMIN" }, loading: false });
    renderKnowledgeBase();

    expect(await screen.findByRole("heading", { name: "No published articles yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Manage articles" })).toHaveAttribute("href", "/admin/knowledge");
  });

  it("explains that the empty knowledge base is public and does not invent an article", async () => {
    mockUseAuth.mockReturnValue({ user: null, loading: false });
    renderKnowledgeBase();

    expect(await screen.findByText(/This knowledge base is public/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manage articles" })).not.toBeInTheDocument();
    expect(screen.getByText("0 articles")).toBeInTheDocument();
  });
});
