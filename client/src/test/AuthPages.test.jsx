import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "../context/AuthContext";
import { ToastProvider } from "../context/ToastContext";
import { LoginPage } from "../pages/AuthPages";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("../services/api", () => ({
  default: { get, post },
  getErrorMessage: (error) => error.response?.data?.error?.message || "Something went wrong",
}));

function renderLogin() {
  return render(
    <AuthProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={["/login"]}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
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
    renderLogin();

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
    renderLogin();

    await user.type(screen.getByLabelText("Email address"), "avery@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Email or password is incorrect");
  });
});
