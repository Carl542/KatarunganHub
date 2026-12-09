"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { apiFetch } from "@/lib/apiClient";
import styles from "./AuditLogs.module.css";

const emptyFilters = { search: "", module: "", from: "", to: "" };
const columns = ["Date & Time", "Actor", "Activity", "Module", "Case Reference", "Actions"];
const timestampFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila",
});

function timestampLabel(value) {
  const time = Date.parse(value);
  return Number.isFinite(time) ? timestampFormat.format(time) : "Not recorded";
}

function AuditDetails({ entry, onDismiss }) {
  const dialog = useRef(null);
  const heading = useId();

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  const details = [
    ["Date & Time", timestampLabel(entry.timestamp)],
    ["Actor", entry.actorName || "Not recorded"],
    ["Activity", entry.activity],
    ["Module", entry.module],
    ["Case Reference", entry.caseReference || "Not recorded"],
  ];

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={heading} onCancel={(event) => {
      event.preventDefault();
      onDismiss();
    }}>
      <header className={styles.punongDialogHeader}>
        <h2 id={heading} className="font-display text-xl font-semibold">Audit Entry Details</h2>
        <button type="button" className={`${styles.button} ${styles.punongClose}`} aria-label="Close dialog" onClick={onDismiss}>
          <Icon name="close" />
        </button>
      </header>
      <p className="mt-1 text-sm text-foreground-muted">Time zone: Asia/Manila</p>
      <dl>
        {details.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="flex justify-end">
        <button type="button" className={styles.button} onClick={onDismiss}>Close</button>
      </div>
    </dialog>
  );
}

export default function PunongAuditLogs() {
  const moduleLabel = useId();
  const [draft, setDraft] = useState(emptyFilters);
  const [request, setRequest] = useState({ filters: emptyFilters, page: 1 });
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(request.page) });
    for (const [key, value] of Object.entries(request.filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    apiFetch(`/audit-logs/punong?${params}`, {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
    }).then((data) => {
      if (!controller.signal.aborted) setResult({ request, data, modules: data.modules });
    }).catch(() => {
      if (!controller.signal.aborted) setResult((previous) => ({ request, error: true, modules: previous?.modules }));
    });
    return () => controller.abort();
  }, [request]);

  const loading = result?.request !== request;
  const data = loading ? null : result?.data;
  const invalidDates = Boolean(draft.from && draft.to && draft.from > draft.to);
  const filtered = Object.values(request.filters).some(Boolean);
  const first = data ? (request.page - 1) * data.pageSize + 1 : 0;
  const totalPages = data ? Math.ceil(data.total / data.pageSize) : 0;

  function changeFilter(event) {
    const { name, value } = event.target;
    setDraft((previous) => ({ ...previous, [name]: value }));
  }

  return (
    <div className={styles.page}>
      <h1 className="font-display text-2xl font-semibold">Audit Logs</h1>
      <p className="mt-1 text-sm text-foreground-muted">Read-only record of staff activity.</p>

      <form aria-label="Audit log filters" className={`${styles.secretaryFilters} ${styles.punongFilters}`} onSubmit={(event) => {
        event.preventDefault();
        if (!invalidDates) setRequest({ filters: { ...draft, search: draft.search.trim() }, page: 1 });
      }}>
        <label>Search
          <input type="search" name="search" value={draft.search} onChange={changeFilter} maxLength={160}
            placeholder="Actor, activity, module, or case" />
        </label>
        <label><span id={moduleLabel}>Module</span>
          <select aria-labelledby={moduleLabel} name="module" value={draft.module} onChange={changeFilter}>
            <option value="">All modules</option>
            {result?.modules?.map((module) => <option key={module}>{module}</option>)}
          </select>
        </label>
        <label>Date From<input type="date" name="from" value={draft.from} onChange={changeFilter} aria-invalid={invalidDates} /></label>
        <label>Date To<input type="date" name="to" value={draft.to} onChange={changeFilter} aria-invalid={invalidDates} /></label>
        {invalidDates && <p className="text-sm text-danger" role="alert">Date To must be on or after Date From.</p>}
        <div className={styles.secretaryControls}>
          <button type="button" className={styles.button} onClick={() => {
            setDraft(emptyFilters);
            setRequest({ filters: emptyFilters, page: 1 });
          }}>Reset Filters</button>
          <button type="submit" className={`${styles.button} ${styles.secretaryApply}`} disabled={invalidDates}>Apply Filters</button>
        </div>
      </form>

      <section className={styles.panel} aria-labelledby="punong-audit-records">
        <div className={styles.secretaryHeading}>
          <div>
            <h2 id="punong-audit-records" className="font-display text-xl font-semibold">Activity Records</h2>
            <p className="text-sm text-foreground-muted">Dates and times in Asia/Manila</p>
          </div>
          {data && <span role="status">{data.total.toLocaleString("en-PH")} {data.total === 1 ? "record" : "records"}</span>}
        </div>

        {loading && <p className={styles.secretaryState} role="status">Loading audit logs&hellip;</p>}
        {!loading && result?.error && <div className={styles.secretaryState}>
          <p role="alert" className="text-danger">Could not load audit logs.</p>
          <button type="button" className={styles.button} onClick={() => setRequest({ ...request })}>Retry</button>
        </div>}
        {data?.total === 0 && <p className={styles.secretaryState} role="status">
          {filtered ? "No activity records match the applied filters." : "No audit entries yet."}
        </p>}
        {data?.total > 0 && <>
          <div className={styles.tableWrap}>
            <table className={styles.table} aria-label="Audit logs">
              <colgroup>{[19, 17, 22, 14, 15, 13].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
              <thead><tr>{columns.map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>{data.entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{entry.timestamp ? <time dateTime={entry.timestamp}>{timestampLabel(entry.timestamp)}</time> : "Not recorded"}</td>
                  <td className="font-medium">{entry.actorName || "Not recorded"}</td>
                  <td>{entry.activity}</td>
                  <td><span className={styles.badge}>{entry.module}</span></td>
                  <td>{entry.caseReference && entry.caseId ? (
                    <Link className="text-primary hover:underline" href={`/dashboard/cases/${entry.caseId}`}>{entry.caseReference}</Link>
                  ) : entry.caseReference || "Not recorded"}</td>
                  <td><button type="button" className={styles.button} onClick={() => setSelected(entry)}>View Details</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <nav className={styles.pagination} aria-label="Audit log pages">
            <span aria-live="polite">{data.entries.length ? `${first}\u2013${first + data.entries.length - 1} of ${data.total}` : "No records on this page"}</span>
            <div>
              <button type="button" className={styles.button} disabled={request.page === 1}
                onClick={() => setRequest({ ...request, page: request.page - 1 })}>Previous</button>
              <span>Page {request.page} of {totalPages}</span>
              <button type="button" className={styles.button} disabled={request.page >= totalPages}
                onClick={() => setRequest({ ...request, page: request.page + 1 })}>Next</button>
            </div>
          </nav>
        </>}
      </section>
      {selected && <AuditDetails entry={selected} onDismiss={() => setSelected(null)} />}
    </div>
  );
}
