import { useEffect, useState } from "react";
import { AlertCircle, Download, FileSpreadsheet, RefreshCw, Send } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession, ConsumptionRecord, OrganizationMember } from "../lib/api";

type Props = { session: AuthSession };
const MAX_EXPORT_ROWS = 50_000;
const PAGE_SIZE = 1_000;

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export default function Reports({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [resource, setResource] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [members, setMembers] = useState<OrganizationMember[]>([]);
  const [recipientId, setRecipientId] = useState(session.user_id);

  useEffect(() => {
    if (!organizationId) return;
    api.organizationMembers(session.access_token, organizationId)
      .then(result => setMembers(result.items))
      .catch(() => setMembers([]));
  }, [organizationId, session.access_token]);

  async function sendEmailReport() {
    if (!organizationId || !recipientId) return;
    if (startDate && endDate && startDate > endDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await api.emailMeasuredReport(session.access_token, organizationId, {
        recipient_user_id: recipientId,
        start_date: startDate || null,
        end_date: endDate || null,
        resource_type: resource || null,
      });
      setMessage(`Sent ${result.record_count.toLocaleString()} measured records to ${result.recipient}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Email report could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function exportRecords() {
    if (!organizationId) return;
    if (startDate && endDate && startDate > endDate) {
      setError("Start date must be on or before end date.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const rows: ConsumptionRecord[] = [];
      let offset = 0;
      while (offset < MAX_EXPORT_ROWS) {
        const page = await api.listRecords(
          session.access_token, organizationId, PAGE_SIZE, offset,
          resource || null, startDate || null, endDate || null,
        );
        rows.push(...page.filter(row => row.data_source !== "simulated"));
        offset += page.length;
        if (page.length < PAGE_SIZE) break;
      }
      if (!rows.length) {
        setMessage("No measured records matched this report filter.");
        return;
      }
      const columns: (keyof ConsumptionRecord)[] = [
        "id", "facility_id", "department", "resource_type", "timestamp",
        "consumption_value", "unit", "production_volume", "production_unit",
        "source_record_id", "data_source",
      ];
      const lines = [columns.join(","), ...rows.map(row => columns.map(column => csvCell(row[column])).join(","))];
      const blob = new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `sense-intelligence-records-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setMessage(`Exported ${rows.length.toLocaleString()} persisted records.${rows.length === MAX_EXPORT_ROWS ? " Export limit reached; narrow the date range for additional records." : ""}`);
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "export" } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Report export could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">OPERATIONAL REPORTING</span><h2>Data exports</h2></div></div>
      <div className="data-intro glass-panel"><div className="data-intro-icon"><FileSpreadsheet size={22} /></div><div><h3>Export your organization's persisted records</h3><p>Generate a CSV from the records available to your authenticated workspace. Filters are applied by the backend, and the export includes provenance fields so uploaded and user-entered records remain traceable.</p></div></div>
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">REPORT FILTERS</span><h3>Choose the records to export</h3></div><span className="upload-limit">Up to 50,000 rows</span></div>
        <div className="forecast-fields analytics-fields">
          <label>Resource<select value={resource} onChange={event => setResource(event.target.value)}><option value="">All resources</option><option value="electricity">Electricity</option><option value="water">Water</option><option value="fuel">Fuel</option></select></label>
          <label>Start date<input type="date" value={startDate} max={endDate || undefined} onChange={event => setStartDate(event.target.value)} /></label>
          <label>End date<input type="date" value={endDate} min={startDate || undefined} onChange={event => setEndDate(event.target.value)} /></label>
        </div>
        <p className="forecast-hint">The export is limited to 50,000 records per request. For larger datasets, narrow the date range or resource filter.</p>
        <label className="report-recipient">Email report to an organization member<select value={recipientId} onChange={event=>setRecipientId(event.target.value)}><option value="">Select recipient</option>{members.map(member=><option key={member.user_id} value={member.user_id}>{member.full_name} · {member.email}</option>)}</select></label>
        <p className="forecast-hint">Email delivery uses Brevo. Only active members of this organization can receive reports. Email reports include measured records only and exclude simulated data.</p>
        <button className="primary-button upload-action" disabled={busy} onClick={exportRecords}>{busy ? <><RefreshCw size={15} className="spin" /> Preparing CSV...</> : <><Download size={15} /> Export CSV</>}</button>
        <button className="primary-button upload-action" disabled={busy||!recipientId} onClick={sendEmailReport}>{busy ? <><RefreshCw size={15} className="spin" /> Sending report...</> : <><Send size={15} /> Email measured report</>}</button>
        {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
        {message && <div className="import-result" role="status">{message}</div>}
      </div>
    </section>
  );
}
