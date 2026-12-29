import { useEffect, useState } from "react";
import { Activity, AlertCircle, ArrowDownRight, ArrowUpRight, BrainCircuit, CheckCircle2, ClipboardCheck, Database, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { api } from "../lib/api";
import type { AdvisorResponse, AuthSession, DataQualityReport, FacilityBenchmark, InvestigationItem, InvestigationFinding, SavingsVerification, ScenarioSummary } from "../lib/api";

type Props = { session: AuthSession };
const today = () => new Date().toISOString().slice(0, 10);
const monthAgo = () => { const d = new Date(); d.setUTCDate(d.getUTCDate() - 29); return d.toISOString().slice(0, 10); };
const fmt = (n: number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

export default function IntelligenceHub({ session }: Props) {
  const organizationId = session.organizations[0]?.id ?? "";
  const [startDate, setStartDate] = useState(monthAgo());
  const [endDate, setEndDate] = useState(today());
  const [resource, setResource] = useState("electricity");
  const [quality, setQuality] = useState<DataQualityReport | null>(null);
  const [benchmark, setBenchmark] = useState<FacilityBenchmark | null>(null);
  const [advisorQuestion, setAdvisorQuestion] = useState("Which resource has the highest measured total?");
  const [advisor, setAdvisor] = useState<AdvisorResponse | null>(null);
  const [findingId, setFindingId] = useState("");
  const [investigationStatus, setInvestigationStatus] = useState<"open" | "in_progress" | "resolved">("open");
  const [assigneeId, setAssigneeId] = useState("");
  const [investigationNote, setInvestigationNote] = useState("");
  const [investigations, setInvestigations] = useState<InvestigationItem[]>([]);
  const [findings, setFindings] = useState<InvestigationFinding[]>([]);
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [scenarioId, setScenarioId] = useState("");
  const [verificationStart, setVerificationStart] = useState("");
  const [verificationEnd, setVerificationEnd] = useState("");
  const [verifications, setVerifications] = useState<SavingsVerification[]>([]);\n  const [emissionFactor, setEmissionFactor] = useState("");\n  const [emissionSource, setEmissionSource] = useState("");\n  const [carbonEstimate, setCarbonEstimate] = useState<CarbonEstimate | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh() {
    if (!organizationId) return;
    setBusy(true); setError("");
    try {
      const [q, b, i, s, a, o] = await Promise.all([
        api.dataQuality(session.access_token, organizationId, startDate, endDate),
        api.benchmark(session.access_token, organizationId, resource, startDate, endDate),
        api.investigations(session.access_token, organizationId),
        api.savingsVerifications(session.access_token, organizationId),
        api.anomalyFindings(session.access_token, organizationId),
        api.optimizationScenarios(session.access_token, organizationId),
      ]);
      setQuality(q); setBenchmark(b); setInvestigations(i.items);
      setVerifications(s.items); setFindings(a.items); setScenarios(o.items);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Industrial intelligence data could not be loaded.");
    } finally { setBusy(false); }
  }
