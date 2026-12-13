import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import AutomationPage from "../pages/AutomationPage";

const { get, post, put, patch } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: { get, post, put, patch },
  };
});

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter>
        <AutomationPage />
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("workflow automation administration", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
    put.mockReset();
    patch.mockReset();
  });

  it("tests rule conditions against a ticket and displays the condition result", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/automations") {
        return Promise.resolve({
          data: {
            data: {
              rules: [{
                _id: "rule-1",
                name: "Network triage",
                trigger: "category_matched",
                conditions: [{ field: "category", value: "Network" }],
                actions: [{ type: "add_tag", value: "triage" }],
                enabled: true,
              }],
            },
          },
        });
      }
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { teams: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockResolvedValue({
      data: {
        data: {
          ticket: "FT-1001",
          matches: true,
          conditions: [{ field: "category", expected: "Network", actual: "Network", matched: true }],
        },
      },
    });

    renderPage();
    await user.type(await screen.findByLabelText("Test conditions against ticket ID"), "ticket-123");
    await user.click(screen.getByRole("button", { name: /Test conditions/i }));

    expect(await screen.findByText(/Conditions match · FT-1001/)).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith("/automations/rule-1/test", { ticketId: "ticket-123" });
  });

  it("creates a category rule with an allowlisted action configuration", async () => {
    const user = userEvent.setup();
    get.mockImplementation((url) => {
      if (url === "/automations") return Promise.resolve({ data: { data: { rules: [] } } });
      if (url === "/teams/workload") return Promise.resolve({ data: { data: { teams: [] } } });
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockResolvedValue({ data: { data: { rule: { _id: "rule-new" } } } });

    renderPage();
    await user.click(await screen.findByRole("button", { name: /New automation/i }));
    await user.type(screen.getByLabelText("Rule name"), "Network intake");
    await user.selectOptions(screen.getByLabelText("Trigger"), "category_matched");
    await user.click(screen.getByRole("button", { name: /Add condition/i }));
    await user.selectOptions(screen.getByLabelText("Field"), "category");
    await user.selectOptions(screen.getByLabelText("Equals"), "Network");
    await user.clear(screen.getByLabelText("Tag"));
    await user.type(screen.getByLabelText("Tag"), "triage");
    await user.click(screen.getByRole("button", { name: "Create rule" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith("/automations", expect.objectContaining({
      name: "Network intake",
      trigger: "category_matched",
      conditions: [{ field: "category", operator: "equals", value: "Network" }],
      actions: [{ type: "add_tag", value: "triage", recipient: "" }],
    })));
  });
});
