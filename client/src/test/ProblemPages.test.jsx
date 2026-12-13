import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ToastProvider } from "../context/ToastContext";
import { ProblemDetailPage } from "../pages/ProblemPages";

const { get, post, patch, deleteRequest } = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  deleteRequest: vi.fn(),
}));

vi.mock("../services/api", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    default: { get, post, patch, delete: deleteRequest },
  };
});

const suggestedIncident = {
  _id: "incident-1",
  ticketNumber: "FT-1001",
  title: "Laptop display black after sleep",
  status: "Open",
  category: "Hardware",
  priority: "High",
  matchReasons: ["Same category: Hardware", "Shared keywords: laptop, display"],
  confirmed: false,
};
const manualIncident = {
  ...suggestedIncident,
  _id: "incident-2",
  ticketNumber: "FT-2002",
  title: "Laptop display flickers after sign-in",
};

let linked = false;
let linkedIncident = null;

function renderPage() {
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/agent/problems/problem-1"]}>
        <Routes>
          <Route
            path="/agent/problems/:id"
            element={<ProblemDetailPage base="/agent/problems" ticketBase="/agent/tickets" />}
          />
        </Routes>
      </MemoryRouter>
    </ToastProvider>,
  );
}

describe("problem investigation pages", () => {
  beforeEach(() => {
    linked = false;
    linkedIncident = null;
    get.mockReset();
    post.mockReset();
    patch.mockReset();
    deleteRequest.mockReset();
    get.mockImplementation((url) => {
      if (url === "/problems/problem-1") {
        return Promise.resolve({
          data: {
            data: {
              problem: {
                _id: "problem-1",
                problemNumber: "PRB-1001",
                title: "Laptop display failures after sleep",
                description: "Investigate recurring reports of laptop displays remaining black after sleep.",
                category: "Hardware",
                priority: "High",
                status: "Investigating",
                rootCause: "",
                workaround: "",
                permanentResolution: "",
                closureDetails: "",
                owner: { _id: "agent-1", name: "Support Agent" },
                createdBy: { name: "Support Agent" },
                createdAt: "2026-12-01T10:00:00.000Z",
                linkedIncidents: linked ? [linkedIncident] : [],
              },
              activity: [],
            },
          },
        });
      }
      if (url === "/problems/suggestions") {
        return Promise.resolve({
          data: {
            data: {
              suggestions: linkedIncident === suggestedIncident ? [] : [suggestedIncident],
              keywords: ["laptop", "display"],
            },
          },
        });
      }
      if (url === "/problems/incidents") {
        return Promise.resolve({ data: { data: { incidents: [manualIncident] } } });
      }
      if (url === "/problems/owners") {
        return Promise.resolve({ data: { data: { owners: [{ _id: "agent-1", name: "Support Agent", role: "AGENT" }] } } });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    post.mockImplementation((url, payload) => {
      if (url.endsWith("/incidents")) {
        linked = true;
        linkedIncident = payload.incidentId === manualIncident._id ? manualIncident : suggestedIncident;
        return Promise.resolve({ data: { success: true } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });
  });

  it("keeps historical matches visibly unconfirmed until staff explicitly links them", async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText("Suggested · not linked")).toBeInTheDocument();
    expect(screen.getByText(/not evidence of a shared root cause/)).toBeInTheDocument();
    expect(screen.getByLabelText("Root cause")).toHaveValue("");

    await user.click(screen.getByRole("button", { name: "Confirm and link incident" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/problems/problem-1/incidents", { incidentId: "incident-1" }));
    expect(await screen.findByText("Confirmed related incidents")).toBeInTheDocument();
    expect(await screen.findByText("No historical incidents match the current category and keywords.")).toBeInTheDocument();
  });

  it("allows staff to search and explicitly link incidents beyond the suggestion list", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText("Suggested · not linked");
    await user.type(screen.getByLabelText("Find another incident"), "FT-2002");
    await user.click(screen.getByRole("button", { name: "Search incidents" }));
    expect(await screen.findByText("FT-2002 · Laptop display flickers after sign-in")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Confirm incident link" }));

    await waitFor(() => expect(post).toHaveBeenCalledWith("/problems/problem-1/incidents", { incidentId: "incident-2" }));
    expect(await screen.findByRole("button", { name: /Remove confirmed link/i })).toBeInTheDocument();
  });
});
