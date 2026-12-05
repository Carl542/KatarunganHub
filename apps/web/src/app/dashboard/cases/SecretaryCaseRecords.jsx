"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Icon from "@/components/Icon";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { apiFetch } from "@/lib/apiClient";
import { SECRETARY_CASES_API, SECRETARY_CASE_FILTERS, secretaryCaseGroup } from "@/lib/secretaryCaseSummary";
import styles from "./SecretaryCaseRecords.module.css";

const casesPath = "/dashboard/cases";
const pageSize = 10;
const types = { all: "All Types", Lupon: "Lupon", "Non-Lupon": "Non-Lupon" };
const columns = ["Case Reference", "Case Title", "Case Type", "Date Filed", "Status", "Actions"];
const filingDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });

function updateParams(changes) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  window.history.replaceState(null, "", url);
}

function CaseTable({ records, returnTo }) {
  return <table className={styles.table} aria-label="Case records">
    <colgroup>{columns.map((name) => <col key={name} />)}</colgroup>
    <thead><tr>{columns.map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
    <tbody>
      {records.map((record) => {
        const href = `${casesPath}/${record.id}${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;
        const hasDate = Boolean(record.filed_at && Number.isFinite(Date.parse(record.filed_at)));
        return <tr key={record.id}>
          <td><Link href={href} className={`ref-number ${styles.reference}`}>{record.reference_number}</Link></td>
          <td>{record.title || "—"}</td>
          <td>{record.type || "—"}</td>
          <td>{hasDate ? <time dateTime={record.filed_at}>{filingDate.format(new Date(record.filed_at))}</time> : "Not recorded"}</td>
          <td><SecretaryCaseStatus status={record.status} /></td>
          <td><Link href={href} aria-label={`View details for ${record.reference_number}`} className={`admin-button admin-button-secondary ${styles.details}`}>View Details</Link></td>
        </tr>;
      })}
    </tbody>
  </table>;
}

export default function SecretaryCaseRecords() {
  const params = useSearchParams();
  const group = params.get("group");
  const type = params.get("type");
  const chosenGroup = Object.hasOwn(SECRETARY_CASE_FILTERS, group) ? group : "all";
  const chosenType = Object.hasOwn(types, type) ? type : "all";
  const search = params.get("q") || "";
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    apiFetch(SECRETARY_CASES_API)
      .then((records) => { if (current) setResult({ records }); })
      .catch(() => { if (current) setResult({ error: true }); });
    return () => { current = false; };
  }, [attempt]);

  const records = result?.records ?? [];
  const term = search.trim().toLowerCase();
  const filtered = records.filter((record) =>
    (chosenGroup === "all" || secretaryCaseGroup(record.status) === chosenGroup)
    && (chosenType === "all" || record.type === chosenType)
    && (!term || [record.reference_number, record.title, record.status].some((value) => value?.toLowerCase().includes(term))),
  );
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const requestedPage = Number(params.get("page"));
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(pages, requestedPage)) : 1;
  const start = (page - 1) * pageSize;
  const end = Math.min(start + pageSize, filtered.length);
  const hasFilters = chosenType !== "all" || chosenGroup !== "all" || Boolean(search);
  const disabled = !result || result.error;
  const apply = (key, value) => updateParams({ [key]: value === "all" && key !== "q" ? "" : value, page: "" });

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div>
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">Cases</h1>
        <p className="mt-1 text-sm text-foreground-muted">Barangay case records. Filing dates are shown in Asia/Manila.</p>
      </div>
      <Link href={`${casesPath}/register`} className="admin-button admin-button-primary"><Icon name="plus" /> Register Case</Link>
    </header>

    <section className={`admin-panel ${styles.filterCard}`} aria-labelledby="secretary-case-filters">
      <h2 id="secretary-case-filters" className="font-display text-lg font-semibold">Case Filters</h2>
      <div className={styles.filters}>
        <label>Case type<select disabled={disabled} value={chosenType} onChange={(event) => apply("type", event.target.value)}>
          {Object.entries(types).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Case status<select disabled={disabled} value={chosenGroup} onChange={(event) => apply("group", event.target.value)}>
          {Object.entries(SECRETARY_CASE_FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className={styles.search}>Search cases<input type="search" value={search} disabled={disabled} onChange={(event) => apply("q", event.target.value)} placeholder="Reference, title, or status" /></label>
        <button type="button" disabled={disabled || (!hasFilters && page === 1)} className="admin-button admin-button-secondary"
          onClick={() => updateParams({ q: "", group: "", type: "", page: "" })}>Reset Filters</button>
      </div>
    </section>

    <section className="admin-panel" aria-label="Case results" aria-busy={!result}>
      {!result && <p role="status" className={styles.state}>Loading case records…</p>}
      {result?.error && <div role="alert" className={styles.state}>Could not load case records.{" "}
        <button type="button" className="admin-button admin-button-secondary" onClick={() => { setResult(null); setAttempt((value) => value + 1); }}>Retry</button>
      </div>}
      {result?.records && filtered.length === 0 && <p role="status" className={styles.state}>
        {records.length ? "No case records match these filters." : "No case records yet."}
      </p>}
      {filtered.length > 0 && <>
        <CaseTable records={filtered.slice(start, end)} returnTo={params.size ? `${casesPath}?${params}` : ""} />
        <footer className={styles.footer}>
          <p role="status">Showing {start + 1}–{end} of {filtered.length} case {filtered.length === 1 ? "record" : "records"}</p>
          <nav className={styles.pagination} aria-label="Case record pages">
            <button type="button" disabled={page === 1} className="admin-button admin-button-secondary" onClick={() => updateParams({ page: page - 1 })}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button type="button" disabled={page === pages} className="admin-button admin-button-secondary" onClick={() => updateParams({ page: page + 1 })}>Next</button>
          </nav>
        </footer>
      </>}
    </section>
  </div>;
}
