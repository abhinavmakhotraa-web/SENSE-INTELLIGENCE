export type Organization = { id: string; name: string; role: string };
export type AuthSession = {
  access_token: string;
  token_type: "bearer";
  expires_in: number;
  user_id: string;
  full_name: string;
  email: string;
  organizations: Organization[];
};
export type ResourceSummary = {
  resource_type: "electricity" | "water" | "fuel";
  unit: string;
  total_consumption: number;
  record_count: number;
  data_scope: "measured" | "simulated";
};
export type DashboardSummary = {
  record_count: number;
  measured_record_count: number;
  simulated_record_count: number;
  facility_count: number;
  measured_facility_count: number;
  simulated_facility_count: number;
  latest_record_at: string | null;
  resources: ResourceSummary[];
  data_status: "ready" | "empty";
};
export type TrendPoint = { day: string; total_consumption: number; record_count: number };
export type ConsumptionTrend = {
  resource_type: "electricity" | "water" | "fuel";
  unit: string;
  start_date: string;
  end_date: string;
  points: TrendPoint[];
};
export type AnomalyFinding = {
  id: string;
  record_id: string;
  facility_id: string;
  resource_type: "electricity" | "water" | "fuel";
  unit: string;
  observed_at: string;
  observed_value: number;
  rolling_median: number;
  anomaly_score: number;
  robust_z_score: number;
  severity: "low" | "medium" | "high";
  explanation: string;
};
export type AnomalyRun = {
  id: string;
  organization_id: string;
  analysis_type: string;
  model_name: string;
  model_version: string;
  status: string;
  parameters: Record<string, unknown>;
  total_records: number;
  groups_evaluated: number;
  anomalies_found: number;
  created_at: string;
  findings: AnomalyFinding[];
};
export type ImportResult = {
  id: string;
  organization_id: string;
  original_filename: string;
  data_source: string;
  status: string;
  total_rows: number;
  accepted_rows: number;
  rejected_rows: number;
  created_at: string;
  issues: { row_number: number; field: string; message: string }[];
};

export type ForecastRun = {
  id: string;
  organization_id: string;
  resource_type: "electricity" | "water" | "fuel";
  facility_id: string;
  unit: string;
  production_adjusted?: boolean;
  production_unit?: string | null;
  data_scope?: "measured" | "simulated";
  model_name: string;
  model_version: string;
  status: "completed";
  training_observations: number;
  evaluation_observations: number;
  metrics: { mae: number; rmse: number; r2: number | null };
  evaluation_method: string;
  forecast_horizon_days: number;
  forecast: { day: string; predicted_consumption: number; lower_bound?: number; upper_bound?: number }[];
  limitations: string[];
  created_at: string;
};

export type ConsumptionRecord = {
  id: string;
  facility_id: string;
  department: string | null;
  resource_type: "electricity" | "water" | "fuel";
  timestamp: string;
  consumption_value: number;
  unit: string;
  production_volume: number | null;
  production_unit: string | null;
  source_record_id: string;
  data_source: "uploaded" | "user_entered" | "simulated";
};

export type OptimizationScenario = {
  id: string;
  organization_id: string;
  facility_id: string;
  resource_type: "electricity" | "water" | "fuel";
  start_date: string;
  end_date: string;
  unit: string;
  baseline_consumption: number;
  target_reduction_pct: number;
  estimated_consumption_reduction: number;
  estimated_remaining_consumption: number;
  unit_cost: number | null;
  currency_code: string | null;
  estimated_cost_saving: number | null;
  implementation_cost: number | null;
  estimated_simple_roi_pct: number | null;
  estimated_payback_days: number | null;
  observed_days: number;
  record_count: number;
  status: "scenario_only";
  assumptions: string[];
  created_at: string;
};


export type ResourceIntensityItem = {
  facility_id: string;
  department: string | null;
  resource_type: "electricity" | "water" | "fuel";
  consumption_unit: string;
  production_unit: string;
  total_consumption: number;
  total_production: number;
  consumption_per_production_unit: number;
  record_count: number;
  production_record_count: number;
};

export type ResourceIntensityReport = {
  start_date: string;
  end_date: string;
  measured_records_only: true;
  excluded_records_without_production: number;
  items: ResourceIntensityItem[];
};


export type OrganizationMember = { user_id: string; full_name: string; email: string; role: string };
export type InvestigationFinding = AnomalyFinding & { investigation_status: "open" | "in_progress" | "resolved"; assignee_user_id: string | null };
export type ScenarioSummary = { id: string; created_at: string; facility_id: string; resource_type: string; start_date: string; end_date: string; baseline_consumption: number; unit: string; estimated_cost_saving: number | null; currency_code: string | null };

export type CarbonEstimate = {
  id: string; created_at: string; resource_type: string; start_date: string; end_date: string;
  consumption_total: number; consumption_unit: string; emission_factor_kg_co2e_per_unit: number;
  emission_factor_source: string; estimated_emissions_kg_co2e: number;
  estimated_emissions_tonnes_co2e: number; record_count: number; data_source_scope: string; limitations: string[];
};
export type DataQualityReport = {
  start_date: string; end_date: string; total_records: number; measured_records: number;
  simulated_records: number; data_quality_score: number | null;
  checks: { key: string; label: string; affected_records: number; status: string; detail: string }[];
  mixed_unit_groups: { facility_id: string; resource_type: string; unit_count: number }[];
  import_batches_by_status: Record<string, number>; interpretation: string;
};
export type FacilityBenchmark = {
  resource_type: string; start_date: string; end_date: string; method: string;
  benchmarks: { facility_id: string; consumption_unit: string; production_unit: string; consumption_per_production_unit: number; peer_median_intensity: number; difference_from_peer_median_pct: number | null; peer_count: number; record_count: number }[];
  limitations: string[];
};
export type AdvisorResponse = { answer: string; evidence: { resource_type: string; unit: string; total_consumption: number; record_count: number }[]; supported: boolean; data_scope: string; ai_mode?: "gemini" | "deterministic_fallback" | "not_used"; provider_status?: string; suggested_questions?: string[] };
export type InvestigationItem = { id: string; created_at: string; finding_id: string; status: "open" | "in_progress" | "resolved"; assignee_user_id: string | null; note: string; facility_id: string; resource_type: string; severity: string; observed_at: string };
export type SavingsVerification = { id: string; created_at: string; scenario_id: string; facility_id: string; resource_type: string; unit: string; verification_start: string; verification_end: string; observed_days: number; record_count: number; baseline_expected_consumption: number; actual_consumption: number; measured_difference_vs_baseline: number; unit_cost: number | null; currency_code: string | null; estimated_cost_difference: number | null; status: string; limitations: string[] };

export type ResourceBudget = {
  id: string;
  created_at: string;
  facility_id: string;
  resource_type: "electricity" | "water" | "fuel";
  period_start: string;
  period_end: string;
  consumption_budget: number;
  consumption_unit: string;
  unit_cost: number | null;
  currency_code: string | null;
  actual_consumption: number | null;
  variance_consumption: number | null;
  consumption_utilization_pct: number | null;
  actual_cost: number | null;
  budget_cost: number | null;
  variance_cost: number | null;
  record_count: number;
  actual_status: "no_measured_data" | "unit_mismatch" | "measured";
  limitations: string[];
};

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = "ApiError";
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api/v1").replace(/\/$/, "");

async function request<T>(path: string, options: RequestInit = {}, token?: string, organizationId?: string): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (organizationId) headers.set("X-Organization-ID", organizationId);
  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = body?.detail;
    const message = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((item: { msg?: string }) => item.msg).join("; ") : "The request could not be completed.";
    if (response.status === 401 && token && typeof window !== "undefined") window.dispatchEvent(new Event("sense-auth-expired"));
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export const api = {
  requestPasswordReset: (email: string) =>
    request<{ message: string }>("/auth/password-reset/request", { method: "POST", body: JSON.stringify({ email }) }),
  confirmPasswordReset: (token: string, newPassword: string) =>
    request<{ message: string }>("/auth/password-reset/confirm", { method: "POST", body: JSON.stringify({ token, new_password: newPassword }) }),
  emailMeasuredReport: (token: string, organizationId: string, payload: { recipient_user_id: string; start_date: string | null; end_date: string | null; resource_type: string | null }) =>
    request<{ sent: boolean; recipient: string; record_count: number; start_date: string; end_date: string; data_scope: string; limitations: string[] }>("/reports/email", { method: "POST", body: JSON.stringify(payload) }, token, organizationId),
  register: (payload: { full_name: string; email: string; password: string; organization_name: string }) =>
    request<AuthSession>("/auth/register", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<AuthSession>("/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  summary: (token: string, organizationId: string) =>
    request<DashboardSummary>("/analytics/summary", {}, token, organizationId),
  trend: (token: string, organizationId: string, resource: string, startDate: string, endDate: string) =>
    request<ConsumptionTrend>(`/analytics/trend?resource_type=${resource}&start_date=${startDate}&end_date=${endDate}`, {}, token, organizationId),




  resourceBudgets: (token: string, organizationId: string, startDate?: string, endDate?: string) => {
    const params = new URLSearchParams();
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    return request<{ items: ResourceBudget[] }>(`/intelligence/budgets${params.toString() ? "?" + params.toString() : ""}`, {}, token, organizationId);
  },
  createResourceBudget: (token: string, organizationId: string, payload: {
    facility_id: string; resource_type: string; period_start: string; consumption_budget: number;
    consumption_unit: string; unit_cost: number | null; currency_code: string | null;
  }) => request<ResourceBudget>("/intelligence/budgets", { method: "POST", body: JSON.stringify(payload) }, token, organizationId),
  createStarterDataset: (token: string, organizationId: string) =>
    request<{ created: boolean; batch_id: string; records_created: number; data_source: "simulated"; message: string; facilities?: string[]; resources?: string[]; date_start?: string; date_end?: string }>("/intelligence/sample-data", { method: "POST" }, token, organizationId),
  estimateCarbon: (token: string, organizationId: string, payload: { resource_type: string; start_date: string; end_date: string; emission_factor_kg_co2e_per_unit: number; emission_factor_source: string }) =>
    request<CarbonEstimate>("/intelligence/carbon-estimate", { method: "POST", body: JSON.stringify(payload) }, token, organizationId),
  organizationMembers: (token: string, organizationId: string) =>
    request<{ items: OrganizationMember[] }>("/intelligence/members", {}, token, organizationId),
  anomalyFindings: (token: string, organizationId: string) =>
    request<{ items: InvestigationFinding[] }>("/intelligence/anomalies", {}, token, organizationId),
  optimizationScenarios: (token: string, organizationId: string) =>
    request<{ items: ScenarioSummary[] }>("/intelligence/scenarios", {}, token, organizationId),
  dataQuality: (token: string, organizationId: string, startDate: string, endDate: string) =>
    request<DataQualityReport>(`/intelligence/data-quality?start_date=${startDate}&end_date=${endDate}`, {}, token, organizationId),
  benchmark: (token: string, organizationId: string, resource: string, startDate: string, endDate: string) =>
    request<FacilityBenchmark>(`/intelligence/benchmark?resource_type=${encodeURIComponent(resource)}&start_date=${startDate}&end_date=${endDate}`, {}, token, organizationId),
  askAdvisor: (token: string, organizationId: string, question: string) =>
    request<AdvisorResponse>("/intelligence/advisor", { method: "POST", body: JSON.stringify({ question }) }, token, organizationId),
  investigations: (token: string, organizationId: string) =>
    request<{ items: InvestigationItem[] }>("/intelligence/investigations", {}, token, organizationId),
  updateInvestigation: (token: string, organizationId: string, payload: { finding_id: string; status: "open" | "in_progress" | "resolved"; assignee_user_id?: string | null; note?: string }) =>
    request<InvestigationItem>("/intelligence/investigations", { method: "POST", body: JSON.stringify(payload) }, token, organizationId),
  verifySavings: (token: string, organizationId: string, scenarioId: string, startDate: string, endDate: string) =>
    request<SavingsVerification>("/intelligence/savings/verify", { method: "POST", body: JSON.stringify({ scenario_id: scenarioId, start_date: startDate, end_date: endDate }) }, token, organizationId),
  savingsVerifications: (token: string, organizationId: string) =>
    request<{ items: SavingsVerification[] }>("/intelligence/savings", {}, token, organizationId),
  resourceIntensity: (token: string, organizationId: string, startDate: string, endDate: string, resource: string | null, facilityId: string | null = null) => {
    const params = new URLSearchParams({ start_date: startDate, end_date: endDate });
    if (resource) params.set("resource_type", resource);
    if (facilityId) params.set("facility_id", facilityId);
    return request<ResourceIntensityReport>(`/analytics/resource-intensity?${params.toString()}`, {}, token, organizationId);
  },
  runAnomaly: (token: string, organizationId: string, resource: string | null) =>
    request<AnomalyRun>("/analytics/anomalies/run" + (resource ? "?resource_type=" + encodeURIComponent(resource) : ""), { method: "POST" }, token, organizationId),
  runForecast: (token: string, organizationId: string, facilityId: string, resource: string, horizonDays: number, productionAdjusted = false, includeSimulated = false) =>
    request<ForecastRun>(
      `/analytics/forecast/run?facility_id=${encodeURIComponent(facilityId)}&resource_type=${encodeURIComponent(resource)}&horizon_days=${horizonDays}&production_adjusted=${productionAdjusted}&include_simulated=${includeSimulated}`,
      { method: "POST" },
      token,
      organizationId,
    ),
  listRecords: (token: string, organizationId: string, limit: number, offset: number, resource: string | null, startDate: string | null, endDate: string | null) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (resource) params.set("resource_type", resource);
    if (startDate) params.set("start_date", startDate);
    if (endDate) params.set("end_date", endDate);
    return request<ConsumptionRecord[]>(`/imports/consumption?${params.toString()}`, {}, token, organizationId);
  },
  createOptimizationScenario: (token: string, organizationId: string, payload: {
    facility_id: string;
    resource_type: string;
    start_date: string;
    end_date: string;
    target_reduction_pct: number;
    unit_cost: number | null;
    currency_code: string | null;
    implementation_cost: number | null;
  }) => request<OptimizationScenario>("/analytics/optimization/scenario", { method: "POST", body: JSON.stringify(payload) }, token, organizationId),
  importFile: (token: string, organizationId: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>("/imports/consumption", { method: "POST", body: form }, token, organizationId);
  },
};
