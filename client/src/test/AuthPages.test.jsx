import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { LoginPage, RegisterPage } from "../pages/AuthPages";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../services/api", () => ({
  default: { get, post },
  getErrorMessage: (error) => error.response?.data?.error?.message || "Something went wrong",
}));

function renderAuth(initialPath = "/login") {
  return render(
    <AuthProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/app" element={<h1>Member workspace</h1>} />
            <Route path="/admin" element={<h1>Admin workspace</h1>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </AuthProvider>,
  );
}

describe("login workflow", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    get.mockRejectedValue({ response: { status: 401 } });
  });

  it("signs a member in and routes them to their workspace", async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({
      data: { data: { user: { name: "Avery Member", email: "avery@example.com", role: "USER" } } },
    });
    renderAuth("/login");

    await user.type(screen.getByLabelText("Email address"), "avery@example.com");
    await user.type(screen.getByLabelText("Password"), "correct-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("heading", { name: "Member workspace" })).toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalledWith("/auth/login", {
      email: "avery@example.com",
      password: "correct-password",
    }));
  });

  it("shows a clear error for invalid credentials", async () => {
    const user = userEvent.setup();
    post.mockRejectedValue({ response: { data: { error: { message: "Email or password is incorrect" } } } });
    renderAuth("/login");

    await user.type(screen.getByLabelText("Email address"), "avery@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect");
  });
});

describe("registration workflow", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    get.mockRejectedValue({ response: { status: 401 } });
  });

  it("blocks mismatched passwords before submitting", async () => {
    const user = userEvent.setup();
    renderAuth("/register");

    await user.type(screen.getByLabelText("Full name"), "Jordan Lee");
    await user.type(screen.getByLabelText("Email address"), "jordan@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.type(screen.getByLabelText("Confirm password"), "different123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Passwords do not match");
    expect(post).not.toHaveBeenCalled();
  });

  it("registers a new user and navigates to the member workspace", async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({
      data: { data: { user: { _id: "u1", name: "Jordan Lee", email: "jordan@example.com", role: "USER" } } },
    });
    renderAuth("/register");

    await user.type(screen.getByLabelText("Full name"), "Jordan Lee");
    await user.type(screen.getByLabelText("Email address"), "jordan@example.com");
    await user.type(screen.getByLabelText("Password"), "password123");
    await user.type(screen.getByLabelText("Confirm password"), "password123");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByRole("heading", { name: "Member workspace" })).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/auth/register", {
      name: "Jordan Lee",
      email: "jordan@example.com",
      password: "password123",
    });
  });
});
