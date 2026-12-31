import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "./App";

const organizationId = "123e4567-e89b-42d3-a456-426614174000";
const authResponse = {
  access_token: "test-access-token",
  token_type: "bearer",
  expires_in: 1800,
  user_id: "user-1",
  full_name: "Test Operator",
  email: "operator@example.com",
  organizations: [{ id: organizationId, name: "Test Manufacturing", role: "owner" }],
};
const emptySummary = {
  record_count: 0,
  facility_count: 0,
  latest_record_at: null,
  resources: [],
  data_status: "empty",
};
const emptyTrend = {
  resource_type: "electricity",
  unit: "",
  start_date: "2026-01-01",
  end_date: "2026-01-07",
  points: [],
};

function jsonResponse(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function mockApi(importResponse?: unknown) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/auth/login") || url.endsWith("/auth/register")) return jsonResponse(authResponse);
    if (url.endsWith("/analytics/summary")) return jsonResponse(emptySummary);
    if (url.includes("/analytics/trend")) return jsonResponse(emptyTrend);
    if (url.includes("/analytics/anomalies/run")) return jsonResponse({
      id: "run-1", organization_id: organizationId, analysis_type: "anomaly_detection",
      model_name: "IsolationForest", model_version: "1.6.1", status: "completed",
      parameters: {}, total_records: 80, groups_evaluated: 1, anomalies_found: 1,
      created_at: "2026-01-01T00:00:00Z", findings: [{
        id: "finding-1", record_id: "record-1", facility_id: "plant-a",
        resource_type: "electricity", unit: "kwh", observed_at: "2026-01-01T00:00:00Z",
        observed_value: 250, rolling_median: 10, anomaly_score: 0.4,
        robust_z_score: 10, severity: "high", explanation: "Unusual consumption pattern; not proof of cause."
      }]
    });
    if (url.endsWith("/imports/consumption")) return jsonResponse(importResponse ?? {
      id: "batch-1", organization_id: organizationId, original_filename: "meter.csv",
      data_source: "uploaded", status: "accepted", total_rows: 1, accepted_rows: 1,
      rejected_rows: 0, created_at: "2026-01-01T00:00:00Z", issues: [],
    }, 201);
    return jsonResponse({ detail: "Unexpected endpoint" }, 404);
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
});

describe("SENSE INTELLIGENCE real-data application", () => {
  it("starts with the welcome screen and opens login", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: /intelligencein motion/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));
    expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/email address/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it("loads the real-data empty state after authentication", async () => {
    mockApi();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "operator@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: /log in to workspace/i }));

    expect(await screen.findByText(/no operational records yet/i)).toBeInTheDocument();
    expect(screen.getByText(/test manufacturing/i)).toBeInTheDocument();
    expect(sessionStorage.getItem("sense-intelligence-session")).toContain("test-access-token");
  });

  it("uploads a selected operational CSV and displays the server result", async () => {
    mockApi();
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "operator@example.com" } });
    fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "test-password" } });
    fireEvent.click(screen.getByRole("button", { name: /log in to workspace/i }));
    await screen.findByText(/no operational records yet/i);

    fireEvent.click(screen.getByRole("button", { name: /import data/i }));
    const file = new File(["organization_id,facility_id,resource_type,timestamp,consumption_value,unit,source_record_id"], "meter.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText(/choose operational data file/i), { target: { files: [file] } });
    fireEvent.click(screen.getByRole("button", { name: /import operational data/i }));

    await waitFor(() => expect(screen.getByText(/import processed: accepted/i)).toBeInTheDocument());
    expect(document.querySelector(".result-stats")?.textContent).toContain("1 accepted");
  });
});


it("runs anomaly detection using the authenticated workspace API", async () => {
  mockApi();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "operator@example.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "test-password" } });
  fireEvent.click(screen.getByRole("button", { name: /log in to workspace/i }));
  await screen.findByText(/no operational records yet/i);
  fireEvent.click(screen.getByRole("button", { name: /run anomaly analysis/i }));
  expect(await screen.findByText(/analysis completed/i)).toBeInTheDocument();
  expect(screen.getByText(/plant-a · electricity/i)).toBeInTheDocument();
});


it("shows account and workspace settings from the authenticated session", async () => {
  mockApi();
  render(<App />);
  fireEvent.click(screen.getByRole("button", { name: /^log in$/i }));
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "operator@example.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "test-password" } });
  fireEvent.click(screen.getByRole("button", { name: /log in to workspace/i }));
  await screen.findByText(/no operational records yet/i);
  fireEvent.click(screen.getByRole("button", { name: /settings/i }));
  expect(await screen.findByRole("heading", { name: /account and workspace settings/i })).toBeInTheDocument();
  expect(screen.getAllByText("Test Operator").length).toBeGreaterThanOrEqual(2);
  expect(screen.getAllByText("Test Manufacturing").length).toBeGreaterThanOrEqual(2);
  expect(screen.getByText(organizationId)).toBeInTheDocument();
});

it("opens authentication when adding another account from Settings", async () => {
  mockApi();
  sessionStorage.setItem("sense-intelligence-session", JSON.stringify(authResponse));
  sessionStorage.setItem("sense-intelligence-sessions", JSON.stringify([authResponse]));
  render(<App />);
  await screen.findByText(/no operational records yet/i);
  fireEvent.click(screen.getByRole("button", { name: /settings/i }));
  expect(await screen.findByRole("heading", { name: /account and workspace settings/i })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /add another account/i }));
  expect(await screen.findByRole("heading", { name: /welcome back/i })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: /sign up/i }));
  fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Second Operator" } });
  fireEvent.change(screen.getByLabelText(/organization/i), { target: { value: "Second Factory" } });
  fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "second@example.com" } });
  fireEvent.change(screen.getByLabelText(/^password$/i), { target: { value: "second-account-password" } });
  fireEvent.click(screen.getByRole("button", { name: /create workspace/i }));
  expect(await screen.findByText(/no operational records yet/i)).toBeInTheDocument();
  expect(sessionStorage.getItem("sense-intelligence-session")).toContain("test-access-token");
});


it("removes a saved inactive account without affecting the active session", async () => {
  const secondAccount = { ...authResponse, user_id: "user-2", full_name: "Second Operator", email: "second@example.com", access_token: "second-token" };
  mockApi();
  sessionStorage.setItem("sense-intelligence-session", JSON.stringify(authResponse));
  sessionStorage.setItem("sense-intelligence-sessions", JSON.stringify([authResponse, secondAccount]));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<App />);
  await screen.findByText(/no operational records yet/i);
  fireEvent.click(screen.getByRole("button", { name: /settings/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove second@example.com" }));
  await waitFor(() => expect(JSON.parse(sessionStorage.getItem("sense-intelligence-sessions") || "[]")).toHaveLength(1));
  expect(sessionStorage.getItem("sense-intelligence-session")).toContain("test-access-token");
  expect(screen.queryByText("second@example.com")).not.toBeInTheDocument();
});

it("removes the active account and activates another saved account", async () => {
  const secondAccount = { ...authResponse, user_id: "user-2", full_name: "Second Operator", email: "second@example.com", access_token: "second-token" };
  mockApi();
  sessionStorage.setItem("sense-intelligence-session", JSON.stringify(authResponse));
  sessionStorage.setItem("sense-intelligence-sessions", JSON.stringify([authResponse, secondAccount]));
  vi.spyOn(window, "confirm").mockReturnValue(true);
  render(<App />);
  await screen.findByText(/no operational records yet/i);
  fireEvent.click(screen.getByRole("button", { name: /settings/i }));
  fireEvent.click(await screen.findByRole("button", { name: "Remove operator@example.com" }));
  await waitFor(() => expect(sessionStorage.getItem("sense-intelligence-session")).toContain("second-token"));
  expect(sessionStorage.getItem("sense-intelligence-sessions")).not.toContain("operator@example.com");
  expect(await screen.findByText("Second Operator")).toBeInTheDocument();
});
