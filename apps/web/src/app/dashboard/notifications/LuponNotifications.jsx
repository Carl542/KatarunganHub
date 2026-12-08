"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { apiFetch } from "@/lib/apiClient";
import caseDetails from "../cases/[id]/SecretaryCaseDetails.module.css";
import { notificationDate } from "./StaffNotificationHistory";
import shared from "./StaffNotificationHistory.module.css";
import styles from "./LuponNotifications.module.css";

const pageSize = 10;
const emptyFilters = { search: "", status: "" };
const badges = { Pending: shared.pending, Sent: shared.all, Failed: shared.failed, Unverified: shared.neutral };

function Status({ value }) {
  return <span className={`${shared.badge} ${badges[value] || shared.neutral}`}>{value}</span>;
}

function Details({ record, trigger, onClose }) {
  const dialog = useRef(null);
  const close = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    close.current.focus();
    return () => {
      element.close();
      trigger?.focus();
    };
  }, [trigger]);

  return <dialog ref={dialog} className={shared.dialog} aria-labelledby="lupon-notification-detail"
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h2 id="lupon-notification-detail" className="font-display text-lg font-semibold">Notification Details</h2>
    <dl>
      <div><dt>Type</dt><dd>{record.channel}</dd></div>
      <div><dt>Case reference</dt><dd>{record.complaint?.reference_number || "Not recorded"}</dd></div>
      <div><dt>Date &amp; Time (Asia/Manila)</dt><dd>{notificationDate(record.created_at)}</dd></div>
      <div><dt>Status</dt><dd><Status value={record.status} /></dd></div>
      <div><dt>Delivery information</dt><dd>{record.deliveryDetail}</dd></div>
    </dl>
    <p className={`mt-3 ${shared.message}`}>{record.message || "No message recorded."}</p>
    <footer className={shared.dialogFooter}>
      <button ref={close} type="button" onClick={onClose} className="admin-button admin-button-secondary">Close</button>
    </footer>
  </dialog>;
}

export default function LuponNotifications() {
  const [draft, setDraft] = useState(emptyFilters);
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [details, setDetails] = useState(null);

  useEffect(() => {
    let active = true;
    apiFetch("/notifications").then((records) => { if (active) setResult({ records }); })
      .catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [attempt]);

  const records = result?.records ?? [];
  const query = filters.search.trim().toLowerCase();
  const matches = records.filter((record) => (!filters.status || filters.status === record.status)
    && (!query || [record.channel, record.status, record.message, record.complaint?.reference_number]
      .some((text) => text?.toLowerCase().includes(query))));
  const start = (page - 1) * pageSize;
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  const disabled = !result || Boolean(result.error);

  return <div className={shared.page}>
    <header>
      <h1 className="font-display text-2xl font-semibold sm:text-3xl">Notifications</h1>
      <p className="mt-1 text-sm text-foreground-muted">View notifications related to your assigned cases and hearing schedules.</p>
    </header>
    <section className={`admin-panel ${styles.card}`} aria-labelledby="lupon-notification-filters">
      <h2 id="lupon-notification-filters" className="font-display text-lg font-semibold">Notification Filters</h2>
      <form className={styles.filters} onSubmit={(event) => { event.preventDefault(); setFilters(draft); setPage(1); }}>
        <label className={shared.field}>Search notifications
          <input type="search" value={draft.search} placeholder="Message, case reference, or status" disabled={disabled}
            className={shared.control} onChange={(event) => setDraft({ ...draft, search: event.target.value })} />
        </label>
        <label className={shared.field}>Status
          <select aria-label="Status" value={draft.status} disabled={disabled} className={shared.control}
            onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
            <option value="">All statuses</option>
            {Object.keys(badges).map((status) => <option key={status}>{status}</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="submit" disabled={disabled} className={`admin-button admin-button-primary ${styles.primary}`}>Apply Filters</button>
          <button type="button" disabled={disabled} className="admin-button admin-button-secondary"
            onClick={() => { setDraft(emptyFilters); setFilters(emptyFilters); setPage(1); }}>Reset Filters</button>
        </div>
      </form>
    </section>
    <section className={`admin-panel ${styles.card}`} aria-labelledby="lupon-notification-history" aria-busy={!result}>
      <header className={`${shared.historyHeading} ${styles.historyHeading}`}>
        <div>
          <h2 id="lupon-notification-history" className="font-display text-lg font-semibold">Notification History</h2>
          <p className="text-xs text-foreground-muted">Times in Asia/Manila</p>
        </div>
        {!disabled && <p role="status" className="text-sm text-foreground-muted">{matches.length} {matches.length === 1 ? "record" : "records"}</p>}
      </header>
      {!result && <p role="status" className={styles.state}>Loading notifications&hellip;</p>}
      {result?.error && <div className={styles.state}><p role="alert" className="text-danger">Could not load notifications.</p>
        <button type="button" className="admin-button admin-button-secondary mt-2"
          onClick={() => { setResult(null); setAttempt((current) => current + 1); }}>Retry</button>
      </div>}
      {!disabled && !matches.length && (records.length
        ? <p className={styles.state}>No notifications match these filters.</p>
        : <div className={caseDetails.scheduleEmpty}>
          <span aria-hidden="true"><Icon name="bell" /></span>
          <div>
            <h3 className="font-semibold">No notifications yet</h3>
            <p>Notifications addressed to your account will appear here.</p>
          </div>
        </div>)}
      {matches.length > 0 && <>
        <table className={styles.table} aria-label="Assigned notification records">
          <thead><tr>{["Type", "Case Reference", "Message Summary", "Date & Time", "Status", "Actions"]
            .map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{matches.slice(start, start + pageSize).map((record) => <tr key={record.id}>
            <td>{record.channel}</td>
            <td>{record.complaint_id && record.complaint?.reference_number
              ? <Link href={`/dashboard/cases/${record.complaint_id}`} className={shared.caseLink}>{record.complaint.reference_number}</Link>
              : "Not recorded"}</td>
            <td><span className={`${shared.message} ${shared.preview}`}>{record.message || "No message recorded"}</span></td>
            <td><time dateTime={record.created_at}>{notificationDate(record.created_at)}</time></td>
            <td><Status value={record.status} /></td>
            <td><button type="button" className={`admin-button admin-button-secondary ${styles.view}`}
              onClick={(event) => setDetails({ record, trigger: event.currentTarget })}><Icon name="eye" />View<span className="sr-only"> notification details</span></button></td>
          </tr>)}</tbody>
        </table>
        <footer className={`${shared.pagination} ${styles.pagination}`}>
          <p className="text-sm text-foreground-muted">Showing {start + 1}&ndash;{Math.min(start + pageSize, matches.length)} of {matches.length}</p>
          <nav className={shared.pageControls} aria-label="Notification pages">
            <button type="button" disabled={page === 1} className="admin-button admin-button-secondary" onClick={() => setPage(page - 1)}>Previous</button>
            <span className="text-sm">Page {page} of {pages}</span>
            <button type="button" disabled={page === pages} className="admin-button admin-button-secondary" onClick={() => setPage(page + 1)}>Next</button>
          </nav>
        </footer>
      </>}
    </section>
    {details && <Details {...details} onClose={() => setDetails(null)} />}
  </div>;
}
