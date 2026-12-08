"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Icon from "@/components/Icon";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { apiFetch } from "@/lib/apiClient";
import { PUNONG_CASES_API, SECRETARY_CASE_FILTERS, punongCaseGroup } from "@/lib/secretaryCaseSummary";
import styles from "./SecretaryCaseRecords.module.css";
import layout from "./LuponCaseRecords.module.css";

const casesPath = "/dashboard/cases";
const types = ["Lupon", "Non-Lupon", "Pending classification"];
const emptyFilters = { q: "", type: "", group: "all" };
const columns = ["Reference", "Case Title", "Type", "Date Filed", "Status", "Action"];
const pageSize = 10;
const filingDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

function updateParams(changes) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  window.history.replaceState(null, "", url);
}

function CaseFilters({ filters, disabled }) {
  const [draft, setDraft] = useState(filters);
  function apply(next) {
    setDraft(next);
    updateParams({ q: next.q.trim(), type: next.type, group: next.group === "all" ? "" : next.group, page: "" });
  }

  return <section className={`admin-panel ${layout.card}`} aria-labelledby="punong-case-filters">
    <h2 id="punong-case-filters" className="font-display text-lg font-semibold">Case Filters</h2>
    <form className={`${styles.filters} ${layout.filters}`} onSubmit={(event) => { event.preventDefault(); apply(draft); }}>
      <label className={layout.search}>Search cases
        <input type="search" placeholder="Reference, title, type, or status" disabled={disabled} value={draft.q}
          onChange={(event) => setDraft({ ...draft, q: event.target.value })} />
      </label>
      <label>Case Type
        <select disabled={disabled} value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value })}>
          <option value="">All Types</option>
          {types.map((type) => <option key={type}>{type}</option>)}
        </select>
      </label>
      <label>Case Status
        <select disabled={disabled} value={draft.group} onChange={(event) => setDraft({ ...draft, group: event.target.value })}>
          {Object.entries(SECRETARY_CASE_FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <div className={layout.actions}>
        <button type="button" disabled={disabled} className="admin-button admin-button-secondary" onClick={() => apply(emptyFilters)}>Reset Filters</button>
        <button type="submit" disabled={disabled} className={`admin-button admin-button-primary ${layout.primary}`}>Apply Filters</button>
      </div>
    </form>
  </section>;
}

function CaseTable({ records, returnTo }) {
  return <table className={styles.table} aria-label="Case records">
    <colgroup>{columns.map((name) => <col key={name} />)}</colgroup>
    <thead><tr>{columns.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
    <tbody>
      {records.map((record) => {
        const href = `${casesPath}/${record.id}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
        const filed = Date.parse(record.filed_at);
        return <tr key={record.id}>
          <td><Link href={href} className={`ref-number ${styles.reference}`}>{record.reference_number}</Link></td>
          <td>{record.title || "Not recorded"}</td>
          <td>{record.type || "Not recorded"}</td>
          <td>{Number.isFinite(filed) ? <time dateTime={record.filed_at}>{filingDate.format(filed)}</time> : "Not recorded"}</td>
          <td><SecretaryCaseStatus status={record.status} /></td>
          <td><Link href={href} aria-label={`View details for ${record.reference_number}`} className={`admin-button admin-button-secondary ${styles.details}`}>View Details</Link></td>
        </tr>;
      })}
    </tbody>
  </table>;
}

export default function PunongCaseRecords() {
  const params = useSearchParams();
  const type = params.get("type");
  const group = params.get("group");
  const filters = {
    q: params.get("q") || "",
    type: types.includes(type) ? type : "",
    group: Object.hasOwn(SECRETARY_CASE_FILTERS, group) ? group : "all",
  };
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    apiFetch(PUNONG_CASES_API).then((records) => { if (active) setResult({ records }); })
      .catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [attempt]);

  const records = result?.records ?? [];
  const term = filters.q.trim().toLowerCase();
  const matches = records.filter((record) =>
    (!filters.type || record.type === filters.type)
    && (filters.group === "all" || punongCaseGroup(record) === filters.group)
    && (!term || [record.reference_number, record.title, record.type, record.status]
      .some((value) => value?.toLowerCase().includes(term))));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const requestedPage = Number(params.get("page"));
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(pages, requestedPage)) : 1;
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, matches.length);
  const disabled = !result || Boolean(result.error);

  return <div className={`${styles.page} ${layout.page}`}>
    <header>
      <h1 className="font-display text-2xl font-semibold sm:text-3xl">Cases</h1>
      <p className="mt-1 text-sm text-foreground-muted">Barangay case records. Filing dates are shown in Asia/Manila.</p>
    </header>
    <CaseFilters key={JSON.stringify(filters)} filters={filters} disabled={disabled} />
    <section className={`admin-panel ${layout.card}`} aria-labelledby="punong-case-records" aria-busy={!result}>
      <div className={`${styles.heading} mb-3`}>
        <h2 id="punong-case-records" className="font-display text-lg font-semibold">Case Records</h2>
        {!disabled && <p role="status" className="text-sm text-foreground-muted">
          {matches.length} matching {matches.length === 1 ? "record" : "records"}
        </p>}
      </div>
      {!result && <p role="status" className="text-sm text-foreground-muted">Loading case records&hellip;</p>}
      {result?.error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-danger">Could not load case records.</p>
        <button type="button" className="admin-button admin-button-secondary"
          onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Retry</button>
      </div>}
      {!disabled && !matches.length && <p className="text-sm text-foreground-muted">
        {records.length ? "No case records match these filters." : "No case records yet."}
      </p>}
      {matches.length > 0 && <>
        <CaseTable records={matches.slice(start, end)} returnTo={params.size ? `${casesPath}?${params}` : ""} />
        <footer className={`${styles.footer} ${layout.footer}`}>
          <p>Showing {start + 1}&ndash;{end} of {matches.length}</p>
          <nav className={styles.pagination} aria-label="Case record pages">
            <button type="button" className="admin-button admin-button-secondary" disabled={page === 1}
              onClick={() => updateParams({ page: page - 1 > 1 ? page - 1 : "" })}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" className="admin-button admin-button-secondary" disabled={page === pages}
              onClick={() => updateParams({ page: page + 1 })}>Next</button>
          </nav>
        </footer>
      </>}
    </section>
  </div>;
}
