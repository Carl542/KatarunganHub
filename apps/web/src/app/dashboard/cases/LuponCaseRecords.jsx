"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { apiFetch } from "@/lib/apiClient";
import styles from "./SecretaryCaseRecords.module.css";
import layout from "./LuponCaseRecords.module.css";

const pageSize = 10;
const initialFilters = { query: "", type: "", status: "" };
const columns = [["Case Reference", "20%"], ["Title", "32%"], ["Type", "14%"], ["Status", "20%"], ["Actions", "14%"]];

export default function LuponCaseRecords() {
  const [draft, setDraft] = useState(initialFilters);
  const [filters, setFilters] = useState(initialFilters);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    let active = true;
    apiFetch("/complaints").then((records) => {
      if (active) setResult({ records });
    }).catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [attempt]);

  const records = result?.records ?? [];
  const valuesFor = (field) => [...new Set(records.map((record) => record[field]).filter(Boolean))].sort();
  const term = filters.query.trim().toLowerCase();
  const matches = records.filter((record) =>
    (!filters.type || filters.type === record.type)
    && (!filters.status || filters.status === record.status)
    && (!term || [record.reference_number, record.title, record.status, record.type]
      .some((value) => value?.toLowerCase().includes(term))));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const start = (page - 1) * pageSize;
  const disabled = !result || Boolean(result.error);

  function apply(next) {
    setFilters(next);
    setPage(1);
  }

  return <div className={`${styles.page} ${layout.page}`}>
    <header>
      <h1 className="font-display text-2xl font-semibold sm:text-3xl">Assigned Cases</h1>
      <p className="mt-1 text-sm text-foreground-muted">Cases assigned to your account or current Pangkat panel.</p>
    </header>
    <section className={`admin-panel ${layout.card}`} aria-labelledby="lupon-filters">
      <h2 id="lupon-filters" className="font-display text-lg font-semibold">Case Filters</h2>
      <form className={`${styles.filters} ${layout.filters}`} onSubmit={(event) => { event.preventDefault(); apply(draft); }}>
        <label className={layout.search}>Search cases
          <input type="search" placeholder="Reference, title, type, or status" disabled={disabled} value={draft.query}
            onChange={(event) => setDraft({ ...draft, query: event.target.value })} />
        </label>
        <label>Case Type
          <select aria-label="Case Type" disabled={disabled} value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
            <option value="">All Types</option>
            {valuesFor("type").map((type) => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label>Status
          <select aria-label="Status" disabled={disabled} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
            <option value="">All Statuses</option>
            {valuesFor("status").map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
        <div className={layout.actions}>
          <button type="button" className="admin-button admin-button-secondary" disabled={disabled}
            onClick={() => { setDraft(initialFilters); apply(initialFilters); }}>Reset Filters</button>
          <button className={`admin-button admin-button-primary ${layout.primary}`} disabled={disabled}>Apply Filters</button>
        </div>
      </form>
    </section>
    <section className={`admin-panel ${layout.card}`} aria-labelledby="lupon-case-records" aria-busy={!result}>
      <div className={`${styles.heading} mb-3`}>
        <h2 id="lupon-case-records" className="font-display text-lg font-semibold">Case Records</h2>
        {!disabled && <p role="status" className="text-sm text-foreground-muted">
          {matches.length} matching {matches.length === 1 ? "case" : "cases"}
        </p>}
      </div>
      {!result && <p role="status" className="text-sm text-foreground-muted">Loading assigned cases&hellip;</p>}
      {result?.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-danger">Could not load assigned cases.</p>
        <button type="button" className="admin-button admin-button-secondary"
          onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Retry</button>
      </div>}
      {!disabled && !matches.length && <p className="text-sm text-foreground-muted">
        {records.length ? "No assigned cases match these filters." : "No cases are assigned to you yet."}
      </p>}
      {matches.length > 0 && <>
        <table className={styles.table} aria-label="Assigned case records">
          <colgroup>{columns.map(([label, width]) => <col key={label} style={{ width }} />)}</colgroup>
          <thead><tr>{columns.map(([label]) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{matches.slice(start, start + pageSize).map((record) => {
            const href = `/dashboard/cases/${record.id}`;
            return <tr key={record.id}>
              <td><Link href={href} className={`ref-number ${styles.reference}`}>{record.reference_number || "Not recorded"}</Link></td>
              <td>{record.title || "Not recorded"}</td>
              <td>{record.type || "Not recorded"}</td>
              <td><SecretaryCaseStatus status={record.status} /></td>
              <td><Link href={href} className={`admin-button admin-button-secondary ${layout.view}`}
                aria-label={`View case ${record.reference_number || record.title || record.id}`}><Icon name="eye" aria-hidden="true" /> View</Link></td>
            </tr>;
          })}</tbody>
        </table>
        <footer className={`${styles.footer} ${layout.footer}`}>
          <p>Showing {start + 1}&ndash;{Math.min(start + pageSize, matches.length)} of {matches.length}</p>
          <nav className={styles.pagination} aria-label="Case record pages">
            <button type="button" className="admin-button admin-button-secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" className="admin-button admin-button-secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
          </nav>
        </footer>
      </>}
    </section>
  </div>;
}
