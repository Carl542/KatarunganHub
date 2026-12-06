"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import styles from "./AuditLogs.module.css";

const emptyFilters = { search: "", module: "", actor: "", from: "", to: "" };
const timestampFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila",
});

export default function SecretaryAuditLogs() {
  const [draft, setDraft] = useState(emptyFilters);
  const [request, setRequest] = useState({ filters: emptyFilters, page: 1 });
  const [result, setResult] = useState(null);

  useEffect(() => {
    let current = true;
    const params = new URLSearchParams({ page: String(request.page) });
    for (const [key, value] of Object.entries(request.filters)) {
      if (value.trim()) params.set(key, value.trim());
    }
    apiFetch(`/audit-logs/secretary?${params}`)
      .then((data) => { if (current) setResult({ request, data }); })
      .catch(() => { if (current) setResult({ request, error: true }); });
    return () => { current = false; };
  }, [request]);

  const loading = result?.request !== request;
  const data = loading ? null : result.data;
  const options = result?.data;
  const invalidDates = draft.from && draft.to && draft.from > draft.to;
  const filtered = Object.values(request.filters).some((value) => value.trim());
  const first = data ? (request.page - 1) * data.pageSize + 1 : 0;
  const update = (event) => setDraft({ ...draft, [event.target.name]: event.target.value });

  return (
    <div className={styles.page}>
      <h1 className="font-display text-2xl font-semibold">Audit Logs</h1>
      <p className="mt-1 text-sm text-foreground-muted">
        Read-only history of case operations. Account and system administration events are outside the Secretary audit scope.
      </p>

      <form className={styles.secretaryFilters} onSubmit={(event) => {
        event.preventDefault();
        if (!invalidDates) setRequest({ filters: draft, page: 1 });
      }}>
        <label className={styles.secretarySearch}>Search activity
          <input type="search" name="search" value={draft.search} onChange={update} maxLength={160}
            placeholder="Search by actor, action, module, or case reference" />
        </label>
        <label><span id="audit-module-label">Module</span>
          <select aria-labelledby="audit-module-label" name="module" value={draft.module} onChange={update}>
            <option value="">All modules</option>
            {options?.modules.map((module) => <option key={module}>{module}</option>)}
          </select>
        </label>
        <label><span id="audit-actor-label">Actor</span>
          <select aria-labelledby="audit-actor-label" name="actor" value={draft.actor} onChange={update}>
            <option value="">All actors</option>
            {options?.actors.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Date From<input type="date" name="from" value={draft.from} onChange={update} /></label>
        <label>Date To<input type="date" name="to" value={draft.to} onChange={update} /></label>
        {invalidDates && <p className="text-sm text-danger" role="alert">Date To must be on or after Date From.</p>}
        <div className={styles.secretaryControls}>
          <button type="button" className={styles.button} onClick={() => {
            setDraft(emptyFilters);
            setRequest({ filters: emptyFilters, page: 1 });
          }}>Reset Filters</button>
          <button className={`${styles.button} ${styles.secretaryApply}`} disabled={Boolean(invalidDates)}>Apply Filters</button>
        </div>
      </form>

      <section className={styles.panel} aria-labelledby="activity-records">
        <div className={styles.secretaryHeading}>
          <div>
            <h2 id="activity-records" className="font-display text-xl font-semibold">Activity Records</h2>
            <p className="text-sm text-foreground-muted">Dates and times in Asia/Manila</p>
          </div>
          {data && <span role="status">{data.total.toLocaleString("en-PH")} {data.total === 1 ? "record" : "records"}</span>}
        </div>

        {loading && <p className={styles.secretaryState} role="status">Loading audit logs&hellip;</p>}
        {!loading && result.error && <div className={styles.secretaryState}>
          <p role="alert" className="text-danger">Could not load audit logs.</p>
          <button type="button" className={styles.button} onClick={() => setRequest({ ...request })}>Retry</button>
        </div>}
        {data?.total === 0 && <p className={styles.secretaryState}>
          {filtered ? "No activity records match the applied filters." : "No case activity has been recorded yet."}
        </p>}
        {data?.total > 0 && (
          <>
            <table className={`${styles.table} ${styles.secretaryTable}`}>
              <colgroup><col style={{ width: "21%" }} /><col style={{ width: "20%" }} />
                <col style={{ width: "28%" }} /><col style={{ width: "15%" }} /><col style={{ width: "16%" }} /></colgroup>
              <thead><tr>{["Date & Time", "Actor", "Action", "Module", "Case Reference"].map((title) =>
                <th scope="col" key={title}>{title}</th>)}</tr></thead>
              <tbody>{data.entries.map((entry) => (
                <tr key={entry.id}>
                  <td>{Number.isFinite(Date.parse(entry.timestamp))
                    ? <time dateTime={entry.timestamp}>{timestampFormat.format(new Date(entry.timestamp))}</time>
                    : "Not recorded"}</td>
                  <td>{entry.actorName || "Not recorded"}</td>
                  <td>{entry.action}</td>
                  <td><span className={styles.badge}>{entry.module}</span></td>
                  <td>{entry.caseReference ? (
                    <Link className="text-primary hover:underline" href={`/dashboard/cases/${entry.caseId}`}>{entry.caseReference}</Link>
                  ) : "Not recorded"}</td>
                </tr>
              ))}</tbody>
            </table>
            <nav className={styles.pagination} aria-label="Audit log pages">
              <span>{data.entries.length ? `${first}\u2013${first + data.entries.length - 1} of ${data.total}` : "No records on this page"}</span>
              <div>
                <button className={styles.button} disabled={request.page === 1}
                  onClick={() => setRequest({ ...request, page: request.page - 1 })}>Previous</button>
                <button className={styles.button} disabled={request.page * data.pageSize >= data.total}
                  onClick={() => setRequest({ ...request, page: request.page + 1 })}>Next</button>
              </div>
            </nav>
          </>
        )}
      </section>
    </div>
  );
}
