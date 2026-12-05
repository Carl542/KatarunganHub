"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import styles from "./AuditLogs.module.css";

const pageSize = 10;
const emptyFilters = { search: "", module: "", from: "", to: "" };
const manila = { timeZone: "Asia/Manila" };
const dayKey = new Intl.DateTimeFormat("en-CA", {
  ...manila, year: "numeric", month: "2-digit", day: "2-digit",
});
const dateLabel = new Intl.DateTimeFormat("en-PH", { ...manila, dateStyle: "medium" });
const timeLabel = new Intl.DateTimeFormat("en-PH", { ...manila, timeStyle: "medium" });

function AuditDetails({ entry, onClose }) {
  const dialog = useRef(null);
  const heading = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const timestamp = new Date(entry.created_at);
  const details = [
    ["Date & Time", `${dateLabel.format(timestamp)}, ${timeLabel.format(timestamp)} (Asia/Manila)`],
    ["Actor", entry.actorName || "Unknown actor"],
    ["Activity", entry.activity],
    ["Module", entry.module],
    ["Case Reference", entry.caseReference || "—"],
  ];
  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={heading} onCancel={onClose}>
      <h2 id={heading} className="font-display text-xl font-semibold">Audit Entry Details</h2>
      <dl>
        {details.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="flex justify-end">
        <button className={styles.button} type="button" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}

export default function AdminAuditLogs() {
  const moduleLabel = useId();
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      const entries = new Map();
      let offset = 0;
      do {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
        const batch = await apiFetch(`/audit-logs/admin?offset=${offset}`, { signal });
        for (const entry of batch.entries) entries.set(entry.id, entry);
        offset = batch.nextOffset;
      } while (offset !== null && !controller.signal.aborted);
      if (!controller.signal.aborted) setResult({ entries: [...entries.values()] });
    }
    load().catch(() => {
      if (!controller.signal.aborted) setResult({ error: true });
    });
    return () => controller.abort();
  }, [retry]);

  function changeFilter(event) {
    const { name, value } = event.target;
    setFilters((previous) => ({ ...previous, [name]: value }));
    setPage(1);
  }

  const entries = result?.entries ?? [];
  const modules = [...new Set(entries.map((entry) => entry.module))].sort();
  const search = filters.search.trim().toLowerCase();
  const invalidRange = filters.from && filters.to && filters.from > filters.to;
  const matches = invalidRange ? [] : entries.filter((entry) => {
    const date = dayKey.format(new Date(entry.created_at));
    return (!filters.module || entry.module === filters.module)
      && (!filters.from || date >= filters.from)
      && (!filters.to || date <= filters.to)
      && [entry.actorName, entry.activity, entry.module, entry.caseReference]
        .some((value) => value?.toLowerCase().includes(search));
  });
  const totalPages = Math.ceil(matches.length / pageSize);
  const start = (page - 1) * pageSize;

  return (
    <section className={styles.page}>
      <h1 className="font-display text-2xl font-semibold">Audit Logs</h1>
      <p className="mt-1 text-sm text-foreground-muted">Read-only record of staff actions. Times shown in Asia/Manila.</p>

      <div className={styles.filters} role="group" aria-label="Audit log filters">
        <label>Search<input type="search" name="search" value={filters.search} onChange={changeFilter} placeholder="Actor, activity, module, or case" /></label>
        <label><span id={moduleLabel}>Module</span><select aria-labelledby={moduleLabel} name="module" value={filters.module} onChange={changeFilter}>
          <option value="">All modules</option>
          {modules.map((module) => <option key={module}>{module}</option>)}
        </select></label>
        <label>From<input type="date" name="from" value={filters.from} onChange={changeFilter} aria-invalid={Boolean(invalidRange)} /></label>
        <label>To<input type="date" name="to" value={filters.to} onChange={changeFilter} aria-invalid={Boolean(invalidRange)} /></label>
        <button className={styles.button} type="button" onClick={() => { setFilters(emptyFilters); setPage(1); }}>Reset filters</button>
      </div>

      {!result && <p className={styles.state} role="status">Loading audit logs…</p>}
      {result?.error && <div className={styles.state} role="alert">
        Could not load audit logs.{" "}
        <button className={styles.button} type="button" onClick={() => { setResult(null); setRetry(retry + 1); }}>Retry</button>
      </div>}
      {invalidRange && <p className={styles.state} role="alert">The end date must be on or after the start date.</p>}
      {result?.entries && !invalidRange && matches.length === 0 && <p className={styles.state} role="status">
        {entries.length ? "No audit entries match these filters." : "No audit entries yet."}
      </p>}

      {matches.length > 0 && <div className={styles.panel}>
        <div className={styles.tableWrap}>
          <table className={styles.table} aria-label="Audit logs">
            <colgroup>{[19, 18, 23, 14, 13, 13].map((width, index) => <col key={index} style={{ width: `${width}%` }} />)}</colgroup>
            <thead><tr>
              {["Date & Time", "Actor", "Activity", "Module", "Case Reference", "View Details"].map((label) => <th key={label} scope="col">{label}</th>)}
            </tr></thead>
            <tbody>
              {matches.slice(start, start + pageSize).map((entry) => {
                const date = new Date(entry.created_at);
                return <tr key={entry.id}>
                  <td><time dateTime={entry.created_at}>{dateLabel.format(date)}<br />{timeLabel.format(date)}</time></td>
                  <td className="font-medium">{entry.actorName || "Unknown actor"}</td>
                  <td>{entry.activity}</td>
                  <td><span className={styles.badge}>{entry.module}</span></td>
                  <td className="ref-number">{entry.caseReference || "—"}</td>
                  <td><button className={styles.button} type="button" onClick={() => setSelected(entry)}>View details</button></td>
                </tr>;
              })}
            </tbody>
          </table>
        </div>
        <nav className={styles.pagination} aria-label="Audit log pages">
          <p aria-live="polite">{start + 1}–{Math.min(start + pageSize, matches.length)} of {matches.length} entries</p>
          <div>
            <button className={styles.button} type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {totalPages}</span>
            <button className={styles.button} type="button" disabled={page === totalPages} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </nav>
      </div>}
      {selected && <AuditDetails entry={selected} onClose={() => setSelected(null)} />}
    </section>
  );
}
