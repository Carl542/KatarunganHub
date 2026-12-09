import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { ROLES } from "@/lib/roles";
import styles from "./StaffNotificationHistory.module.css";

const SECRETARY_STATUSES = ["Pending", "Sent", "Failed", "Unverified"];
const ADMIN_STATUSES = ["Pending", "Sent", "Delivered", "Failed", "Unverified"];
const STATUS_STYLES = { Sent: styles.all, Pending: styles.pending, Queued: styles.pending, Delivered: styles.delivered, Failed: styles.failed };
const DATE_RANGES = [["all", "All Dates"], ["today", "Today"], ["7days", "Last 7 days"], ["30days", "Last 30 days"]];
const SECRETARY_COLUMNS = ["Date & Time", "Message", "Recipient", "Channel", "Status", "Case Reference"];
const PUNONG_COLUMNS = ["Date & Time", "Message", "Channel", "Status", "Case Reference", "Actions"];
const ADMIN_COLUMNS = ["Date & Time", "Message", "Recipient", "Channel", "Status", "Case", "Details"];
const numberFormat = new Intl.NumberFormat("en-PH");
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});
export function notificationDate(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? dateFormat.format(date) : "—";
}

function NotificationIcon({ name, className = "size-5 shrink-0" }) {
  const paths = {
    send: "M22 2 9 15M22 2l-7 20-6-7-7-6 20-7z",
    filter: "M3 4h18l-7 8v6l-4 2v-8z",
    download: "M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5",
    sms: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 9h10M7 13h6",
  };
  if (!paths[name]) return <Icon name={name} className={className} />;
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function Summary({ counts, admin, punong }) {
  const sent = ["Sent", counts.sent, admin || punong ? "Accepted or sent to carrier" : `${counts.sent} of ${counts.total} matching (${counts.sentPct}%)`, admin ? "bell" : "send", styles.all];
  const pending = ["Pending", counts.pending, "Queued or in transit", "clock", styles.pending];
  const metrics = [
    [punong ? "Total Notifications" : "All Notifications", counts.total, "Matching notifications", "bell", styles.all],
    ...(punong ? [sent, pending] : [pending, sent]),
    ...(admin ? [["Delivered", counts.delivered, "Confirmed handset delivery", "check-circle", styles.delivered]] : []),
    ["Failed", counts.failed, "Sending failure recorded", "x-circle", styles.failed],
    ...(admin && counts.unverified > 0 ? [["Unverified", counts.unverified, "Evidence unavailable", "info", styles.neutral]] : []),
  ];
  return (
    <dl className={styles.metricGrid} aria-label="Notification totals">
      {metrics.map(([label, count, description, icon, color]) => (
        <div key={label} className={`admin-panel ${styles.card} ${styles.metric}`}>
          <div className="min-w-0">
            <dt className="font-display text-sm font-semibold">{label}</dt>
            <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{numberFormat.format(count)}</dd>
            <dd className="mt-1 text-sm text-foreground-muted">{description}</dd>
          </div>
          <span className={`${styles.metricIcon} ${color}`}><NotificationIcon name={icon} /></span>
        </div>
      ))}
    </dl>
  );
}

function FilterSelect({ label, value, entries, icon, onChange, disabled }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      <span className={styles.selectWrap}>
        <NotificationIcon name={icon} className={styles.leadingIcon} />
        <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className={styles.control}>
          {entries.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        <Icon name="chevron-right" className={styles.selectChevron} />
      </span>
    </label>
  );
}

function NotificationSearch({ query, onQueryChange, disabled }) {
  return <div className={styles.search}>
    <Icon name="search" className={styles.leadingIcon} />
    <input type="search" aria-label="Search notifications" placeholder="Search notifications&hellip;" value={query}
      onChange={(event) => onQueryChange(event.target.value)} disabled={disabled} className={styles.control} />
  </div>;
}

function NotificationFilters({ filters, setFilters, channels, cases, disabled, canExport, onReset, onExport, admin, punong, query, onQueryChange, onApply }) {
  const update = (key) => (value) => setFilters((previous) => ({ ...previous, [key]: value }));
  const Panel = punong ? "form" : "section";
  return (
    <Panel className={`admin-panel ${styles.card} ${styles.filterCard}`} aria-labelledby="notification-filters-title"
      onSubmit={punong ? (event) => { event.preventDefault(); if (!disabled) onApply(); } : undefined}>
      <h2 id="notification-filters-title" className="flex items-center gap-2 font-display text-lg font-semibold">
        <NotificationIcon name="filter" className="size-5 shrink-0 text-primary" /> Notification Filters
      </h2>
      <div className={styles.filters}>
        {punong && <div className={`${styles.field} ${styles.filterSearch}`}>
          <span>Search</span><NotificationSearch {...{ query, onQueryChange, disabled }} />
        </div>}
        <FilterSelect label="Date Range" icon="calendar" value={filters.dateRange} entries={DATE_RANGES} onChange={update("dateRange")} disabled={disabled} />
        <FilterSelect label="Channel" icon="sms" value={filters.channel} entries={[["all", "All Channels"], ...channels.map((channel) => [channel, channel])]} onChange={update("channel")} disabled={disabled} />
        <FilterSelect label="Status" icon="info" value={filters.status} entries={[["all", "All Statuses"], ...(admin ? ADMIN_STATUSES : SECRETARY_STATUSES).map((status) => [status, status])]} onChange={update("status")} disabled={disabled} />
        <FilterSelect label="Case" icon="file-text" value={filters.caseId} entries={[["all", "All Cases"], ...cases]} onChange={update("caseId")} disabled={disabled} />
        <div className={styles.filterActions}>
          <button type="button" onClick={onReset} disabled={disabled} className={`admin-button admin-button-secondary ${styles.button}`}><Icon name="refresh-cw" /> Reset Filters</button>
          {punong
            ? <button type="submit" disabled={disabled} className={`admin-button admin-button-primary ${styles.button}`}>Apply Filters</button>
            : <button type="button" onClick={onExport} disabled={!canExport} className={`admin-button admin-button-primary ${styles.button} ${styles.export}`}><NotificationIcon name="download" /> {admin ? "Export" : "Export CSV"}</button>}
        </div>
      </div>
    </Panel>
  );
}

function Cell({ label, children }) {
  return <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">{label}</span>{children}</td>;
}

function StatusBadge({ status }) {
  return <span className={`${styles.badge} ${STATUS_STYLES[status] || styles.neutral}`}>{status || "—"}</span>;
}

function NotificationDetails({ row, trigger, onClose, punong }) {
  const dialog = useRef(null);
  const closeButton = useRef(null);
  const title = useId();
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    closeButton.current.focus({ preventScroll: true });
    return () => {
      element.close();
      if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  const fields = [
    ["Recipient role", ROLES[row.recipientRole] || "Not recorded"],
    ["Current account contact", <>{row.maskedContact || "Not available"}<span className={styles.contactNote}>May differ from the original SMS destination.</span></>],
    ["Case reference", row.complaint?.reference_number || "—"],
    ["Recorded at (Asia/Manila)", notificationDate(row.created_at)],
    ["Channel", row.channel],
    ["Status", <StatusBadge status={row.status} />],
    ["Delivery evidence", row.deliveryDetail],
    ["Provider timestamps", "Not recorded"],
  ];
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} onCancel={(event) => { event.preventDefault(); onClose(); }}>
    {punong ? <header className={styles.dialogHeading}>
      <h2 id={title} className="font-display text-lg font-semibold">Notification Details</h2>
      <button ref={closeButton} type="button" className={`admin-button admin-button-secondary ${styles.dialogX}`}
        aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
    </header> : <h2 id={title} className="font-display text-lg font-semibold">Notification Details</h2>}
    <h3 className="mt-3 font-semibold">Message</h3>
    <p className={styles.message}>{row.message || "No safe message content available."}</p>
    <dl>{fields.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <footer className={styles.dialogFooter}>
      <button ref={punong ? undefined : closeButton} type="button" className={`admin-button admin-button-secondary ${styles.dialogClose}`} onClick={onClose}>Close</button>
    </footer>
  </dialog>;
}

function HistoryTable({ rows, canOpenCases, admin, punong, onDetails }) {
  const columns = punong ? PUNONG_COLUMNS : admin ? ADMIN_COLUMNS : SECRETARY_COLUMNS;
  return (
    <table className={styles.table} data-admin={admin || undefined} data-secretary={!admin && !punong || undefined} data-punong={punong || undefined} role="table" aria-label="Notification delivery history">
      <colgroup>{columns.map((column) => <col key={column} />)}</colgroup>
      <thead role="rowgroup"><tr role="row">{columns.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
      <tbody role="rowgroup">
        {rows.map((row) => {
          return (
            <tr key={row.id} role="row">
              <Cell label={admin ? "Date" : "Date & Time"}>
                <time dateTime={row.created_at} className="text-foreground-muted">{notificationDate(row.created_at)}</time>
              </Cell>
              <Cell label="Message"><span className={admin || punong ? `${styles.message} ${styles.preview}` : styles.message}>{row.message || "—"}</span></Cell>
              {!punong && <Cell label="Recipient"><div>{ROLES[row.recipientRole] || (admin ? "—" : "Role not recorded")}<br />
                <span className="text-foreground-muted" title={!admin ? "Masked current account contact. It may differ from the original destination." : undefined}>
                  {row.maskedContact || (admin ? "—" : "Contact unavailable")}
                </span></div></Cell>}
              <Cell label="Channel">
                <span className={styles.channel}>
                  <NotificationIcon name={row.channel?.toLowerCase() === "sms" ? "sms" : "mail"} className="size-4 shrink-0 text-foreground-muted" />
                  {row.channel || "—"}
                </span>
              </Cell>
              <Cell label="Status">
                <StatusBadge status={row.status} />
                {!admin && !punong && row.status === "Failed" && <small className={styles.failureDetail}>{row.deliveryDetail}</small>}
              </Cell>
              <Cell label={admin ? "Case" : "Case Reference"}>
                {canOpenCases && row.complaint_id && row.complaint?.reference_number ? (
                  <Link href={`/dashboard/cases/${row.complaint_id}`} className={punong ? `${styles.caseLink} ${styles.caseReference}` : styles.caseLink} title={punong ? row.complaint.reference_number : undefined}>{row.complaint.reference_number}</Link>
                ) : row.complaint?.reference_number ? (
                  <span className={`ref-number ${admin ? styles.caseReference : ""}`} title={admin ? row.complaint.reference_number : undefined}>{row.complaint.reference_number}</span>
                ) : <span className="text-foreground-muted">—</span>}
              </Cell>
              {(admin || punong) && <Cell label={punong ? "Actions" : "Details"}><button type="button" onClick={(event) => onDetails({ row, trigger: event.currentTarget })} className={`admin-button admin-button-secondary ${styles.detailsButton}`}>{punong ? "View Details" : "View details"}</button></Cell>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Pagination({ filteredCount, pageStart, pageEnd, pageSize, pageSizeOptions, currentPage, totalPages, onPageSizeChange, onPrevious, onNext, punong }) {
  return (
    <footer className={styles.pagination}>
      <p role="status" className="text-sm text-foreground-muted">
        Showing {numberFormat.format(pageStart)} to {numberFormat.format(pageEnd)} of {numberFormat.format(filteredCount)} notification{filteredCount === 1 ? "" : "s"}
      </p>
      <nav aria-label="Notification pages" className={styles.pageControls}>
        {!punong && <select aria-label="Notifications per page" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} className={`${styles.control} ${styles.pageSize}`}>
          {pageSizeOptions.map((size) => <option key={size} value={size}>{size} / page</option>)}
        </select>}
        <button type="button" disabled={currentPage === 1} onClick={onPrevious} aria-label="Previous page" className={`admin-button admin-button-secondary ${styles.button}`}><Icon name="chevron-left" /> Prev</button>
        <span className="text-sm tabular-nums text-foreground-muted">Page {currentPage} of {totalPages}</span>
        <button type="button" disabled={currentPage === totalPages} onClick={onNext} aria-label="Next page" className={`admin-button admin-button-secondary ${styles.button}`}>Next <Icon name="chevron-right" /></button>
      </nav>
    </footer>
  );
}

export default function StaffNotificationHistory({
  canOpenCases, query, onQueryChange, filters, setFilters, channels, cases, counts, loading, error,
  rows, filteredCount, pageStart, pageEnd, currentPage, totalPages, pageSize, pageSizeOptions,
  onPageSizeChange, onPrevious, onNext, onReset, onExport,
  admin = false, punong = false, totalRecords = counts.total, onRetry, onApply,
}) {
  const unavailable = loading || Boolean(error);
  const [selected, setSelected] = useState(null);
  return (
    <div className={styles.page} data-admin={admin || undefined} data-punong={punong || undefined}>
      <header className={styles.pageHeading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-foreground-muted">{admin ? "SMS notification history. Times shown in Asia/Manila." : punong ? "Notification history. Times shown in Asia/Manila." : "Case notification history. Times shown in Asia/Manila."}</p>
        </div>
        {punong
          ? <button type="button" onClick={onExport} disabled={unavailable || !filteredCount}
              className={`admin-button admin-button-primary ${styles.button} ${styles.export}`}><NotificationIcon name="download" /> Export CSV</button>
          : <NotificationSearch {...{ query, onQueryChange }} disabled={unavailable} />}
      </header>

      {!unavailable && <Summary counts={counts} admin={admin} punong={punong} />}
      <NotificationFilters {...{ filters, setFilters, channels, cases, onReset, onExport, admin, punong, query, onQueryChange, onApply }} disabled={unavailable} canExport={!unavailable && filteredCount > 0} />

      <section className={`admin-panel ${styles.card}`} aria-labelledby="notification-history-title" aria-busy={loading}>
        <header className={styles.historyHeading}>
          <h2 id="notification-history-title" className="font-display text-lg font-semibold">Notification History</h2>
          {!unavailable && <p className="text-sm text-foreground-muted">{numberFormat.format(filteredCount)} notification{filteredCount === 1 ? "" : "s"}</p>}
        </header>
        {!admin && !unavailable && totalRecords > 0 && <p className={styles.secretaryNote}>
          For SMS, Sent indicates a recorded submission or carrier handoff. Handset delivery is unconfirmed.
          Pending reflects the last recorded state. Recipient contact shows the masked current account number, which may differ from the original destination.
          {counts.unverified > 0 && ` ${numberFormat.format(counts.unverified)} matching records have unverified status.`}
        </p>}
        {loading && <p role="status" className={styles.historyState}>Loading notifications…</p>}
        {error && <div role="alert" className={`${styles.historyState} text-danger`}>{error}
          {onRetry && <button type="button" onClick={onRetry} className="admin-button admin-button-secondary ms-3">Retry</button>}
        </div>}
        {!unavailable && rows.length === 0 && <p role="status" className={styles.historyState}>{totalRecords ? "No notifications match your filters." : "No notifications yet."}</p>}
        {!unavailable && rows.length > 0 && (
          <>
            <HistoryTable rows={rows} canOpenCases={canOpenCases} admin={admin} punong={punong} onDetails={setSelected} />
            <Pagination {...{ filteredCount, pageStart, pageEnd, pageSize, pageSizeOptions, currentPage, totalPages, onPageSizeChange, onPrevious, onNext, punong }} />
          </>
        )}
      </section>
      {selected && <NotificationDetails {...selected} punong={punong} onClose={() => setSelected(null)} />}
    </div>
  );
}
