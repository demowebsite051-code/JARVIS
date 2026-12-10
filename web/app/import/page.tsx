"use client";

import { useRef, useState } from "react";

// First real (non-mockup) page in the app. Visual structure/CSS ported
// directly from the design's Import.dc.html so the dashboard's look is
// preserved; all interactivity here is real — it calls the actual
// /api/import/paste and /api/import/csv endpoints, no sample data.
//
// Known interim gaps, tracked in PROGRESS.md:
// - No real auth yet, so "submittedBy" is a free-text field defaulting to
//   the same placeholder operator name used elsewhere in the design.
// - Sidebar links point to routes that don't exist yet (other pages are
//   still mockup-only) — expected during the page-by-page migration.
// - Processing is synchronous (request/response), so there is no true
//   per-row progress bar during validation — only real file-upload
//   progress is shown, never a fabricated processing percentage.

type ImportResult = {
  batchId: string;
  status: "completed" | "failed";
  totalRows: number;
  validCount: number;
  invalidCount: number;
  duplicateCount: number;
  errorMessage?: string;
  invalidSamples: { url: string; businessName: string; reason: string }[];
};

const MAX_ROWS = 10000;

function countUrls(text: string) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean).length;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ImportPage() {
  const [urlsText, setUrlsText] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [clientAgency, setClientAgency] = useState("");
  const [submittedBy, setSubmittedBy] = useState("M. Chen");

  const [pasteState, setPasteState] = useState<"idle" | "submitting" | "error">("idle");
  const [pasteError, setPasteError] = useState<string | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [csvState, setCsvState] = useState<"idle" | "uploading" | "error">("idle");
  const [csvError, setCsvError] = useState<string | null>(null);
  const [uploadPct, setUploadPct] = useState(0);

  const [lastResult, setLastResult] = useState<ImportResult | null>(null);
  const [lastSource, setLastSource] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const count = countUrls(urlsText);
  const remaining = Math.max(0, MAX_ROWS - count);
  const pct = Math.min(100, Math.round((count / MAX_ROWS) * 100));
  const overLimit = count > MAX_ROWS;

  async function submitPaste() {
    setPasteError(null);
    if (!businessName.trim()) {
      setPasteState("error");
      setPasteError("Business name is required for pasted URLs.");
      return;
    }
    if (count === 0) {
      setPasteState("error");
      setPasteError("Paste at least one URL first.");
      return;
    }
    setPasteState("submitting");
    try {
      const res = await fetch("/api/import/paste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          urlsText,
          businessName,
          clientAgency: clientAgency || undefined,
          submittedBy,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPasteState("error");
        setPasteError(data.error ?? "Import failed");
        return;
      }
      setPasteState("idle");
      setLastResult(data as ImportResult);
      setLastSource(`Pasted URLs — ${businessName}`);
    } catch (err) {
      setPasteState("error");
      setPasteError(err instanceof Error ? err.message : "Network error");
    }
  }

  function uploadCsv() {
    if (!file) return;
    setCsvError(null);
    setCsvState("uploading");
    setUploadPct(0);

    const form = new FormData();
    form.append("file", file);
    form.append("submittedBy", submittedBy);
    if (clientAgency) form.append("clientAgency", clientAgency);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/import/csv");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setUploadPct(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      let data: ImportResult | { error: string };
      try {
        data = JSON.parse(xhr.responseText);
      } catch {
        setCsvState("error");
        setCsvError("Server returned an unreadable response");
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        setCsvState("error");
        setCsvError((data as { error: string }).error ?? "Import failed");
        return;
      }
      setCsvState("idle");
      setLastResult(data as ImportResult);
      setLastSource(`CSV file — ${file.name}`);
    };
    xhr.onerror = () => {
      setCsvState("error");
      setCsvError("Network error during upload");
    };
    xhr.send(form);
  }

  return (
    <>
      <style>{CSS}</style>
      <div className="page">
        <div className="sidebar">
          <div className="brand">
            <div className="brand-mark">J</div>
            <div>
              <div className="brand-name">JARVIS AI</div>
              <div className="brand-sub">Review Investigation</div>
            </div>
          </div>
          <div className="navgroup">
            <a href="/" className="navitem">Dashboard</a>
            <a href="/import" className="navitem active">Bulk Import</a>
            <a href="/cases" className="navitem">All Cases</a>
            <a href="/analysis" className="navitem">AI Analysis</a>
            <a href="/reports" className="navitem">Report Management</a>
            <a href="/history" className="navitem">History &amp; Logs</a>
            <a href="/settings" className="navitem">Settings</a>
          </div>
          <div className="sidefoot">
            <div className="avatar">MC</div>
            <div>
              <div className="uname">M. Chen</div>
              <div className="urole">Senior Investigator</div>
            </div>
          </div>
        </div>

        <div className="main">
          <div className="topbar">
            <div>
              <h1 className="h1">Bulk Import</h1>
              <p className="sub">
                Import Google review links for AI investigation. Links are only ever read, never
                submitted — reporting stays a manual, human step.
              </p>
            </div>
            <span className="live">
              <span className="live-dot" />
              Live — connected to Supabase
            </span>
          </div>

          <div className="row2">
            <div className="col">
              <div className="card" style={{ height: "100%" }}>
                <p className="section-label">Paste Review Links</p>
                <p className="hintp">
                  One Google review or Maps listing link per line. Duplicates and malformed links
                  are flagged automatically before analysis.
                </p>
                <label className="field-label">Review URLs</label>
                <textarea
                  className="input"
                  rows={7}
                  value={urlsText}
                  onChange={(e) => setUrlsText(e.target.value)}
                  placeholder={
                    "https://www.google.com/maps/reviews/@...\nhttps://search.google.com/local/reviews?placeid=...\nhttps://www.google.com/maps/place/.../review/..."
                  }
                />

                <div className="capbox">
                  <div className="maxrow">
                    <span className="field-label" style={{ margin: 0 }}>
                      Max URLs per batch
                    </span>
                    <input className="input" style={{ width: 90 }} value={MAX_ROWS} readOnly disabled />
                    <span className="hint" style={{ margin: 0 }}>
                      Fixed by the backend&apos;s current synchronous processing limit
                    </span>
                  </div>
                  <div className="caprow">
                    <span>
                      Current: <b>{count}</b> URLs
                    </span>
                    <span>
                      Remaining capacity: <b>{remaining}</b>
                    </span>
                  </div>
                  <div className="capbar">
                    <div className={`capfill ${overLimit ? "over" : ""}`} style={{ width: `${pct}%` }} />
                  </div>
                  {overLimit && (
                    <p className="caperr">
                      This exceeds the {MAX_ROWS}-URL batch limit. Split into multiple imports.
                    </p>
                  )}
                </div>

                <div style={{ height: 14 }} />
                <label className="field-label">Business Name</label>
                <input
                  className="input"
                  type="text"
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Harborview Dental Group — required, applies to every pasted link"
                />
                <div style={{ height: 10 }} />
                <label className="field-label">Client Agency (optional)</label>
                <input
                  className="input"
                  type="text"
                  value={clientAgency}
                  onChange={(e) => setClientAgency(e.target.value)}
                  placeholder="e.g. Harborview Agencies"
                />
                <div style={{ height: 10 }} />
                <label className="field-label">Operator Name</label>
                <input
                  className="input"
                  type="text"
                  value={submittedBy}
                  onChange={(e) => setSubmittedBy(e.target.value)}
                />

                <div style={{ marginTop: 18, display: "flex", gap: 10, alignItems: "center" }}>
                  <button
                    className="btn btn-primary"
                    onClick={submitPaste}
                    disabled={pasteState === "submitting" || overLimit}
                  >
                    {pasteState === "submitting" ? "Validating & importing…" : "Validate & Import"}
                  </button>
                  <button className="btn btn-secondary" onClick={() => setUrlsText("")}>
                    Clear
                  </button>
                  {pasteState === "error" && <span className="errtext">{pasteError}</span>}
                </div>
              </div>
            </div>

            <div className="col">
              <div className="card" style={{ height: "100%" }}>
                <p className="section-label">Upload CSV</p>
                <p className="hintp">
                  Columns required: <strong>review_url</strong>, <strong>business_name</strong>.
                  Optional: client_agency, notes.
                </p>
                <div className="dropzone">
                  <p style={{ fontSize: 13.5, fontWeight: 600, margin: "0 0 4px" }}>
                    Choose a .csv or .xlsx file
                  </p>
                  <p style={{ fontSize: 12, color: "#94A3B8", margin: "0 0 14px" }}>
                    Only the first sheet of an .xlsx file is read
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.xlsx"
                    style={{ display: "none" }}
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  />
                  <button className="btn btn-secondary" onClick={() => fileInputRef.current?.click()}>
                    Browse Files
                  </button>
                </div>
                {file && (
                  <div className="filestatus">
                    <div className="filestatus-row">
                      <strong style={{ fontSize: 13 }}>{file.name}</strong>
                      <span className="filebadge">
                        {(file.type || file.name.split(".").pop()?.toUpperCase()) + " · " + formatSize(file.size)}
                      </span>
                    </div>
                    {csvState === "uploading" && (
                      <div className="capbar" style={{ marginTop: 8 }}>
                        <div className="capfill" style={{ width: `${uploadPct}%` }} />
                      </div>
                    )}
                  </div>
                )}
                <p className="hint">Up to {MAX_ROWS.toLocaleString()} rows per file.</p>
                <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center" }}>
                  <button
                    className="btn btn-primary"
                    onClick={uploadCsv}
                    disabled={!file || csvState === "uploading"}
                  >
                    {csvState === "uploading" ? `Uploading… ${uploadPct}%` : "Validate & Import"}
                  </button>
                  {csvState === "error" && <span className="errtext">{csvError}</span>}
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <p className="section-label">Last Import — Validation Summary</p>
            {!lastResult ? (
              <p className="hintp">No import has been run yet this session.</p>
            ) : (
              <>
                <p className="hintp">
                  {lastSource} · Batch #{lastResult.batchId.slice(0, 8)} ·{" "}
                  {lastResult.status === "completed" ? "Import complete" : "Import failed"}
                </p>
                {lastResult.status === "failed" ? (
                  <p className="errtext">{lastResult.errorMessage}</p>
                ) : (
                  <>
                    <div className="sumgrid">
                      <div className="sumcell">
                        <div className="sumval">{lastResult.totalRows}</div>
                        <div className="sumlabel">Rows processed</div>
                      </div>
                      <div className="sumcell">
                        <div className="sumval" style={{ color: "#15803D" }}>
                          {lastResult.validCount}
                        </div>
                        <div className="sumlabel">Valid &amp; imported</div>
                      </div>
                      <div className="sumcell">
                        <div className="sumval" style={{ color: "#B91C1C" }}>
                          {lastResult.invalidCount}
                        </div>
                        <div className="sumlabel">Invalid, skipped</div>
                      </div>
                      <div className="sumcell">
                        <div className="sumval" style={{ color: "#64748B" }}>
                          {lastResult.duplicateCount}
                        </div>
                        <div className="sumlabel">Duplicates, skipped</div>
                      </div>
                    </div>
                    {lastResult.invalidSamples.length > 0 && (
                      <>
                        <p className="section-label">Invalid Rows (sample)</p>
                        <table className="t">
                          <thead>
                            <tr>
                              <th style={{ width: "38%" }}>Submitted Link</th>
                              <th style={{ width: "22%" }}>Business Name</th>
                              <th style={{ width: "40%" }}>Reason Flagged</th>
                            </tr>
                          </thead>
                          <tbody>
                            {lastResult.invalidSamples.map((row, i) => (
                              <tr key={i}>
                                <td>{row.url}</td>
                                <td>{row.businessName}</td>
                                <td>
                                  <span className="badge b-rejected">
                                    <span className="dot" style={{ background: "currentColor" }} />
                                    Invalid
                                  </span>{" "}
                                  {row.reason}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

const CSS = `
body{margin:0;background:#F8FAFC;color:#0F172A;font-family:'Inter',system-ui,sans-serif;-webkit-font-smoothing:antialiased;font-feature-settings:'tnum'}
.h1,.brand-name,.sumval{font-family:'Plus Jakarta Sans',system-ui,sans-serif;letter-spacing:-0.01em}
.page{display:flex;flex-wrap:wrap;min-height:100vh;width:100%}
.sidebar{flex:0 0 250px;background:#0F172A;padding:26px 14px;display:flex;flex-direction:column;gap:4px;box-sizing:border-box}
.brand{display:flex;align-items:center;gap:10px;padding:4px 10px 26px}
.brand-mark{width:34px;height:34px;border-radius:9px;background:#4F46E5;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:15px;flex:none}
.brand-name{font-size:16px;font-weight:700;color:#fff;line-height:1.15}
.brand-sub{font-size:11px;color:#64748B;font-weight:500}
.navgroup{display:flex;flex-direction:column;gap:2px;margin-bottom:16px}
.navitem{display:block;padding:10px 12px;border-radius:8px;color:#94A3B8;font-size:13.5px;font-weight:500;text-decoration:none}
.navitem:hover{background:#1E293B;color:#E2E8F0}
.navitem.active{background:#1E293B;color:#fff}
.sidefoot{margin-top:auto;border-top:1px solid #1E293B;padding-top:16px;display:flex;align-items:center;gap:10px}
.avatar{width:32px;height:32px;border-radius:999px;background:#334155;color:#E2E8F0;font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
.uname{font-size:13px;font-weight:600;color:#E2E8F0}
.urole{font-size:11px;color:#64748B}
.main{flex:999 1 560px;min-width:0;padding:40px 48px 64px;box-sizing:border-box}
.topbar{display:flex;align-items:flex-start;justify-content:space-between;gap:24px;flex-wrap:wrap;margin-bottom:28px}
.h1{font-size:25px;font-weight:700;color:#0F172A;margin:0 0 6px}
.sub{font-size:14px;color:#64748B;margin:0;max-width:560px}
.live{display:inline-flex;align-items:center;gap:7px;background:#F0FDF4;color:#15803D;border:1px solid #BBF7D0;padding:6px 12px;border-radius:999px;font-size:12px;font-weight:600;white-space:nowrap}
.live-dot{width:6px;height:6px;border-radius:999px;background:#16A34A}
.card{background:#fff;border:1px solid #E2E8F0;border-radius:12px;padding:22px;box-shadow:0 1px 2px rgba(15,23,42,.04),0 2px 6px -2px rgba(15,23,42,.06);box-sizing:border-box}
.section-label{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#64748B;margin:0 0 4px}
.hintp{font-size:12.5px;color:#94A3B8;margin:0 0 14px}
.capbox{margin:14px 0 2px}
.caprow{display:flex;gap:16px;flex-wrap:wrap;font-size:12.5px;color:#64748B;margin-bottom:8px}
.caprow b{color:#0F172A;font-weight:600}
.capbar{height:8px;border-radius:999px;background:#F1F5F9;overflow:hidden}
.capfill{height:100%;border-radius:999px;background:#4F46E5;transition:width .15s}
.capfill.over{background:#DC2626}
.caperr{font-size:12px;color:#B91C1C;margin:8px 0 0;font-weight:600}
.maxrow{display:flex;align-items:center;gap:8px;margin:12px 0 2px;flex-wrap:wrap}
.maxrow input{text-align:center}
.filestatus{margin-top:12px;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:10px 12px}
.filestatus-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
.filebadge{font-size:11.5px;font-weight:600;color:#475569;background:#fff;border:1px solid #E2E8F0;border-radius:999px;padding:3px 9px}
.row2{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.col{flex:1 1 440px;min-width:0}
.field-label{font-size:12.5px;font-weight:600;color:#334155;margin:0 0 6px;display:block}
.input{border:1px solid #CBD5E1;border-radius:8px;padding:10px 12px;font-size:13.5px;color:#1E293B;font-family:inherit;width:100%;box-sizing:border-box}
textarea.input{resize:none;font-family:'SF Mono',ui-monospace,monospace;font-size:12.5px;line-height:1.6}
.btn{display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:8px;font-weight:600;font-size:14px;cursor:pointer;border:1px solid transparent}
.btn:disabled{opacity:.55;cursor:not-allowed}
.btn-primary{background:#4F46E5;color:#fff}
.btn-primary:hover:not(:disabled){background:#4338CA}
.btn-secondary{background:#fff;border:1px solid #CBD5E1;color:#334155}
.btn-secondary:hover{background:#F8FAFC}
.dropzone{border:1.5px dashed #CBD5E1;border-radius:10px;padding:34px 20px;text-align:center;background:#F8FAFC}
.hint{font-size:11.5px;color:#94A3B8;margin:8px 0 0}
.errtext{font-size:12.5px;color:#B91C1C;font-weight:600}
table.t{width:100%;border-collapse:separate;border-spacing:0;overflow:clip;border-radius:10px;border:1px solid #E2E8F0}
.t thead th{background:#F8FAFC;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#64748B;padding:11px 14px;border-bottom:1px solid #E2E8F0;font-weight:700}
.t tbody td{padding:12px 14px;font-size:13px;color:#1E293B;border-bottom:1px solid #F1F5F9;vertical-align:top}
.t tbody tr:last-child td{border-bottom:none}
.badge{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:6px;font-size:12px;font-weight:600;white-space:nowrap}
.dot{width:6px;height:6px;border-radius:999px}
.b-rejected{background:#FEF2F2;color:#B91C1C}
.sumgrid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin:14px 0 20px}
.sumcell{border:1px solid #E2E8F0;border-radius:10px;padding:14px 16px}
.sumval{font-size:21px;font-weight:700}
.sumlabel{font-size:11.5px;color:#64748B;font-weight:600;margin-top:3px}
`;
