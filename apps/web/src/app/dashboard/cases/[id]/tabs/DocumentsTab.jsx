"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, apiDownload } from "@/lib/apiClient";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import Icon from "@/components/Icon";
import { DOCUMENT_TYPES } from "@/lib/documentTypes";
import styles from "../SecretaryCaseDetails.module.css";

const NON_LUPON_DOCUMENT_TYPES = DOCUMENT_TYPES.filter((type) => ["Complaint", "Disposition record"].includes(type));
const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];

export default function DocumentsTab({ caseId, caseData, nonLupon = false, refined = false }) {
  const profile = useCurrentProfile();
  const member = profile?.role === "lupon";
  const punong = profile?.role === "punong";
  const canManage = STAFF_ROLES.includes(profile?.role)
    && (profile?.role !== "lupon" || (caseData?.pangkatPosition === "secretary"
      && caseData.type === "Lupon" && caseData.status !== "Closed" && caseData.workflow_stage === "Pangkat conciliation"));
  const [documents, setDocuments] = useState([]);
  const documentTypes = nonLupon ? NON_LUPON_DOCUMENT_TYPES : DOCUMENT_TYPES;
  const [type, setType] = useState(documentTypes[0]);
  const [file, setFile] = useState(null);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(true);
  const fileInput = useRef(null);
  const inFlight = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [approving, setApproving] = useState(null);
  const [success, setSuccess] = useState("");

  function load() {
    setLoading(true);
    setHistoryError("");
    apiFetch(`/complaints/${caseId}/documents`)
      .then(setDocuments)
      .catch((err) => setHistoryError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function handleCreate(e) {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("type", type);
      if (file) formData.append("file", file);

      await apiFetch(`/complaints/${caseId}/documents`, { method: "POST", body: formData });
      if (punong) setSuccess("Document draft saved.");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  async function handleApprove(docId) {
    if (inFlight.current || !window.confirm("Approve this document draft?")) return;
    inFlight.current = true;
    setApproving(docId);
    setError("");
    setSuccess("");
    try {
      const approved = await apiFetch(`/complaints/${caseId}/documents/${docId}`, { method: "PATCH", body: JSON.stringify({}) });
      setDocuments((rows) => rows.map((row) => row.id === docId ? approved : row));
      setSuccess("Document approved.");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setApproving(null);
    }
  }

  async function handleDownload(doc) {
    setError("");
    try {
      await apiDownload(`/complaints/${caseId}/documents/${doc.id}/download`, doc.original_filename);
    } catch (err) {
      setError(err.message);
    }
  }

  const historyTable = (
    <table className="w-full text-sm" aria-label={refined ? "Document records" : undefined}>
      <thead className="bg-primary-light text-left">
        <tr>
          <th scope="col" className="px-4 py-2">{refined ? "Document Type" : "Type"}</th>
          <th scope="col" className="px-4 py-2">{refined ? "Attachment" : "File"}</th>
          <th scope="col" className="px-4 py-2">Version</th>
          <th scope="col" className="px-4 py-2">Status</th>
          <th scope="col" className="px-4 py-2">Actions</th>
        </tr>
      </thead>
      <tbody>
        {documents.length === 0 && (
          <tr>
            <td className="px-4 py-16 text-center text-foreground-muted" colSpan={5}>
              No documents yet.
            </td>
          </tr>
        )}
        {documents.map((d) => (
          <tr key={d.id} className="border-t">
            <td className="px-4 py-2">{d.type}</td>
            <td className="px-4 py-2">
              {refined ? (d.storage_path ? d.original_filename || "Attachment" : "No attachment") : d.storage_path ? (
                <button onClick={() => handleDownload(d)} className="text-primary font-medium hover:underline">
                  {d.original_filename || "Download"}
                </button>
              ) : (
                <span className="text-foreground-muted">—</span>
              )}
            </td>
            <td className="px-4 py-2">{refined ? d.version || "Not recorded" : d.version}</td>
            <td className="px-4 py-2">{refined ? <span data-case-record-status={d.status}>{d.status || "Not recorded"}</span> : d.status}</td>
            <td className="px-4 py-2">
              <div className="flex flex-wrap items-center gap-2">
              {refined && d.storage_path && <button type="button" onClick={() => handleDownload(d)} className="text-primary font-medium hover:underline" aria-label={`Download ${d.original_filename || d.type}`}>Download</button>}
              {d.status === "Draft" && punong && DOCUMENT_TYPES.includes(d.type) && (
                <button type="button" disabled={Boolean(approving) || submitting} onClick={() => handleApprove(d.id)}
                  className={`admin-button admin-button-secondary ${styles.approveDocument}`} aria-label={`Approve ${d.type}`}>
                  {approving === d.id ? "Approving…" : "Approve"}
                </button>
              )}
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className={refined ? styles.schedules : "flex flex-col gap-4"}>
      {refined && <header>
        <h2 className={styles.overviewHeading}>Case Documents</h2>
        <p className="text-sm text-foreground-muted">{member && !canManage
          ? "View documents and attachments recorded for your assigned case."
          : "Prepare draft documents and review attachments recorded for this case."}</p>
      </header>}
      {canManage && (
      <form onSubmit={handleCreate} className={refined ? `admin-panel ${styles.card} ${styles.scheduleForm}` : "bg-white/90 rounded-sm border border-border p-5 flex flex-col gap-3"}>
        {refined ? <h3 className={styles.workflowHeading}>Create Document Draft</h3> : <h2 className="font-display text-lg font-semibold">Case Documents</h2>}
        <div className={refined ? styles.documentFields : "flex flex-col sm:flex-row sm:items-end gap-3"}>
          <label className="flex flex-col gap-1 flex-1">
            <span className={refined ? "text-sm font-medium text-foreground-muted" : "text-xs font-medium tracking-wide uppercase text-foreground-muted"}>{refined ? "Document Type" : "Document type"}</span>
            <select disabled={refined && submitting} value={type} onChange={(e) => setType(e.target.value)} className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary">
              {documentTypes.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {refined ? <div className={styles.documentAttachment}>
            <span className="text-sm font-medium text-foreground-muted">Attachment (optional)</span>
            <input ref={fileInput} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(event) => setFile(event.target.files?.[0] || null)} />
            <button type="button" disabled={submitting} className="admin-button admin-button-secondary"
              onClick={() => fileInput.current?.click()}>
              <Icon name="upload" /><span>{file?.name || "Choose attachment"}</span>
            </button>
            {file && <button type="button" disabled={submitting} className="text-primary text-sm justify-self-start" onClick={() => {
              fileInput.current.value = "";
              setFile(null);
              fileInput.current.nextElementSibling?.focus();
            }}>Clear attachment</button>}
          </div> : <label className="flex flex-col gap-1 flex-1">
            <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">File (optional)</span>
            <span className="border border-border rounded-sm px-3 min-h-11 bg-white text-sm flex items-center gap-2 cursor-pointer focus-within:outline-3 focus-within:outline-primary">
              <Icon name="upload" className="w-4 h-4 text-foreground-muted shrink-0" />
              <span className="text-foreground-muted truncate">{file ? file.name : "Choose file…"}</span>
              <input
                ref={fileInput}
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="sr-only"
              />
            </span>
          </label>}
          <button
            type="submit"
            disabled={submitting || Boolean(approving)}
            className={refined ? "admin-button admin-button-primary" : "bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium px-4 disabled:opacity-60"}
          >
            {submitting ? "Uploading…" : refined ? "Create Draft" : "Create document"}
          </button>
        </div>
      </form>
      )}

      {error && <p className="text-danger text-sm" role="alert">{error}</p>}
      {success && <p className="text-accent text-sm" role="status">{success}</p>}
      {refined ? <section className={`admin-panel ${styles.scheduleHistory} ${member ? styles.memberHistory : ""}`} aria-labelledby="document-history-heading">
        <header>
          <h3 id="document-history-heading" className={styles.workflowHeading}>Document History</h3>
          {!loading && !historyError && <span className={styles.scheduleCount}>{documents.length} {documents.length === 1 ? "record" : "records"}</span>}
        </header>
        {loading ? <p className={styles.scheduleMessage} role="status">Loading documents…</p>
          : historyError ? <div className={styles.scheduleMessage}>
            <p className="text-danger" role="alert">Could not load document history. {historyError}</p>
            <button type="button" className="admin-button admin-button-secondary" onClick={load}>Retry</button>
          </div> : !documents.length ? <div className={styles.scheduleEmpty}>
            <span aria-hidden="true"><Icon name="file-text" /></span>
            <div><h4>No documents recorded</h4><p>Drafts and other recorded documents for this case will appear here.</p></div>
          </div> : historyTable}
      </section> : <>
        {historyError && <p role="alert" className="text-danger text-sm">{historyError}</p>}
        {loading ? <p className="text-foreground-muted">Loading…</p>
          : <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">{historyTable}</div>}
      </>}
    </div>
  );
}
