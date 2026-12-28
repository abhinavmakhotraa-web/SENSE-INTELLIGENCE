import { useState } from "react";
import type { ChangeEvent } from "react";
import { AlertCircle, CheckCircle2, FileSpreadsheet, FileUp, RefreshCw } from "lucide-react";
import { api } from "../lib/api";
import type { AuthSession, ImportResult } from "../lib/api";

type Props = { session: AuthSession };

export default function DataManagement({ session }: Props) {
  const organizationId = session.organizations[0]?.id;
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    setFile(event.target.files?.[0] ?? null);
    setResult(null);
    setError("");
  }

  async function upload() {
    if (!file || !organizationId) return;
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const imported = await api.importFile(session.access_token, organizationId, file);
      setResult(imported);
      window.dispatchEvent(new Event("sense-data-imported"));
      window.dispatchEvent(new CustomEvent("sense-motion-event", { detail: { type: "import" } }));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The file could not be imported.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="data-page">
      <div className="section-heading"><div><span className="section-kicker">OPERATIONAL DATA</span><h2>Data management</h2></div></div>
      <div className="data-intro glass-panel">
        <div className="data-intro-icon"><FileSpreadsheet size={22} /></div>
        <div><h3>Connect your real resource records</h3><p>Upload measured electricity, water, or fuel observations from your organization's CSV or Excel exports. Accepted rows are stored in your workspace and become the source for analytics.</p></div>
      </div>
      <div className="upload-panel glass-panel">
        <div className="upload-heading"><div><span className="section-kicker">IMPORT DATASET</span><h3>Upload a CSV or Excel file</h3></div><span className="upload-limit">Maximum 15 MB</span></div>
        <label className="file-drop">
          <input aria-label="Choose operational data file" type="file" accept=".csv,.xlsx,.xlsm" onChange={chooseFile} />
          <span className="file-drop-icon"><FileUp size={22} /></span>
          <strong>{file ? file.name : "Choose a file to upload"}</strong>
          <span>{file ? `${(file.size / 1024).toFixed(1)} KB selected` : "CSV, XLSX or XLSM · One observation per row"}</span>
        </label>
        <div className="schema-note"><strong>Required columns:</strong> organization_id, facility_id, resource_type, timestamp, consumption_value, unit, source_record_id. The organization_id in every row must match your workspace ID.<div className="workspace-id"><span>Workspace ID: <code>{organizationId}</code></span><button type="button" onClick={() => organizationId && navigator.clipboard?.writeText(organizationId)}>Copy ID</button></div><a className="template-link" href="/templates/operational_data_template.csv" download>Download blank CSV template</a></div>
        <button className="primary-button upload-action" disabled={!file || busy} onClick={upload}>{busy ? <><RefreshCw size={15} className="spin" /> Importing...</> : <><FileUp size={15} /> Import operational data</>}</button>
        {error && <div className="import-error" role="alert"><AlertCircle size={17} />{error}</div>}
        {result && <div className="import-result" role="status">
          <div className="result-title"><CheckCircle2 size={18} /><strong>Import processed: {result.status.replaceAll("_", " ")}</strong></div>
          <div className="result-stats"><span><strong>{result.accepted_rows}</strong> accepted</span><span><strong>{result.rejected_rows}</strong> rejected</span><span><strong>{result.total_rows}</strong> total rows</span></div>
          {result.issues.length > 0 && <div className="issue-list"><strong>Rows requiring correction</strong>{result.issues.slice(0, 12).map(issue => <p key={`${issue.row_number}-${issue.message}`}>Row {issue.row_number}: {issue.message}</p>)}{result.issues.length > 12 && <p>And {result.issues.length - 12} more issues.</p>}</div>}
        </div>}
      </div>
      <div className="data-guidance glass-panel"><h3>Data integrity rules</h3><ul><li>Use a stable, unique source_record_id for each source observation.</li><li>Consumption values must be non-negative and units must match the selected resource.</li><li>Duplicate records are rejected, never silently overwritten.</li><li>Invalid rows are reported individually; accepted rows are persisted separately.</li><li>Use UTC or include an explicit timezone in timestamps wherever possible.</li></ul></div>
    </section>
  );
}
