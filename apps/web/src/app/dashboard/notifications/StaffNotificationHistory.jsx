import Link from "next/link";
import Icon from "@/components/Icon";
import styles from "./StaffNotificationHistory.module.css";

const STATUS_LABELS = { Sent: "Delivered", Queued: "Pending", Failed: "Failed" };
const STATUS_STYLES = { Sent: styles.delivered, Queued: styles.pending, Failed: styles.failed };
const DATE_RANGES = [["all", "All Dates"], ["today", "Today"], ["7days", "Last 7 days"], ["30days", "Last 30 days"]];
const COLUMN_NAMES = ["Date", "Message", "Channel", "Status", "Case"];
const numberFormat = new Intl.NumberFormat("en-PH");
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});

function NotificationIcon({ name, className = "size-5 shrink-0" }) {
  const paths = {
    filter: "M3 4h18l-7 8v6l-4 2v-8z",
    download: "M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5",
    sms: "M4 4h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9l-5 4v-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM7 9h10M7 13h6",
  };
  if (!paths[name]) return <Icon name={name} className={className} />;
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}

function Summary({ counts }) {
  const metrics = [
    ["All Notifications", counts.total, "Total notifications", "bell", styles.all],
    ["Delivered", counts.delivered, `${counts.deliveredPct}% delivered`, "check-circle", styles.delivered],
    ["Pending", counts.pending, "Waiting for delivery", "clock", styles.pending],
    ["Failed", counts.failed, "Delivery failed", "x-circle", styles.failed],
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
        <select value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} className={styles.control}>
          {entries.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
        </select>
        <Icon name="chevron-right" className={styles.selectChevron} />
      </span>
    </label>
  );
}

function NotificationFilters({ filters, setFilters, channels, cases, disabled, canExport, onReset, onExport }) {
  const update = (key) => (value) => setFilters((previous) => ({ ...previous, [key]: value }));
  return (
    <section className={`admin-panel ${styles.card} ${styles.filterCard}`} aria-labelledby="notification-filters-title">
      <h2 id="notification-filters-title" className="flex items-center gap-2 font-display text-lg font-semibold">
        <NotificationIcon name="filter" className="size-5 shrink-0 text-primary" /> Notification Filters
      </h2>
      <div className={styles.filters}>
        <FilterSelect label="Date Range" icon="calendar" value={filters.dateRange} entries={DATE_RANGES} onChange={update("dateRange")} disabled={disabled} />
        <FilterSelect label="Channel" icon="sms" value={filters.channel} entries={[["all", "All Channels"], ...channels.map((channel) => [channel, channel])]} onChange={update("channel")} disabled={disabled} />
        <FilterSelect label="Status" icon="info" value={filters.status} entries={[["all", "All Statuses"], ...Object.entries(STATUS_LABELS)]} onChange={update("status")} disabled={disabled} />
        <FilterSelect label="Case" icon="file-text" value={filters.caseId} entries={[["all", "All Cases"], ...cases]} onChange={update("caseId")} disabled={disabled} />
        <div className={styles.filterActions}>
          <button type="button" onClick={onReset} disabled={disabled} className={`admin-button admin-button-secondary ${styles.button}`}><Icon name="refresh-cw" /> Reset Filters</button>
          <button type="button" onClick={onExport} disabled={!canExport} className={`admin-button admin-button-primary ${styles.button} ${styles.export}`}><NotificationIcon name="download" /> Export</button>
        </div>
      </div>
    </section>
  );
}

function Cell({ label, children }) {
  return <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">{label}</span>{children}</td>;
}

function HistoryTable({ rows, canOpenCases }) {
  return (
    <table className={styles.table} role="table" aria-label="Notification delivery history">
      <colgroup>{COLUMN_NAMES.map((column) => <col key={column} />)}</colgroup>
      <thead role="rowgroup"><tr role="row">{COLUMN_NAMES.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
      <tbody role="rowgroup">
        {rows.map((row) => {
          const date = new Date(row.created_at);
          return (
            <tr key={row.id} role="row">
              <Cell label="Date">
                {row.created_at && !Number.isNaN(date.getTime()) ? <time dateTime={row.created_at} className="text-foreground-muted">{dateFormat.format(date)}</time> : "—"}
              </Cell>
              <Cell label="Message"><span className={styles.message}>{row.message}</span></Cell>
              <Cell label="Channel">
                <span className={styles.channel}>
                  <NotificationIcon name={row.channel?.toLowerCase() === "sms" ? "sms" : "mail"} className="size-4 shrink-0 text-foreground-muted" />
                  {row.channel || "—"}
                </span>
              </Cell>
              <Cell label="Status">
                <span className={`${styles.badge} ${STATUS_STYLES[row.status] || styles.neutral}`}>{STATUS_LABELS[row.status] || row.status || "—"}</span>
              </Cell>
              <Cell label="Case">
                {canOpenCases && row.complaint?.reference_number ? (
                  <Link href={`/dashboard/cases/${row.complaint_id}`} className={styles.caseLink}>{row.complaint.reference_number}</Link>
                ) : row.complaint?.reference_number ? (
                  <span className="ref-number">{row.complaint.reference_number}</span>
                ) : <span className="text-foreground-muted">—</span>}
              </Cell>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Pagination({ filteredCount, pageStart, pageEnd, pageSize, pageSizeOptions, currentPage, totalPages, onPageSizeChange, onPrevious, onNext }) {
  return (
    <footer className={styles.pagination}>
      <p role="status" className="text-sm text-foreground-muted">
        Showing {numberFormat.format(pageStart)} to {numberFormat.format(pageEnd)} of {numberFormat.format(filteredCount)} notification{filteredCount === 1 ? "" : "s"}
      </p>
      <nav aria-label="Notification pages" className={styles.pageControls}>
        <select aria-label="Notifications per page" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))} className={`${styles.control} ${styles.pageSize}`}>
          {pageSizeOptions.map((size) => <option key={size} value={size}>{size} / page</option>)}
        </select>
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
}) {
  const unavailable = loading || Boolean(error);
  return (
    <div className={styles.page}>
      <header className={styles.pageHeading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Notifications</h1>
          <p className="mt-1 text-sm text-foreground-muted">Delivery history for SMS and email alerts.</p>
        </div>
        <div className={styles.search}>
          <Icon name="search" className={styles.leadingIcon} />
          <input type="search" aria-label="Search notifications" placeholder="Search notifications…" value={query} onChange={(event) => onQueryChange(event.target.value)} disabled={unavailable} className={styles.control} />
        </div>
      </header>

      {!unavailable && <Summary counts={counts} />}
      <NotificationFilters {...{ filters, setFilters, channels, cases, onReset, onExport }} disabled={unavailable} canExport={!unavailable && counts.total > 0} />

      <section className={`admin-panel ${styles.card}`} aria-labelledby="notification-history-title" aria-busy={loading}>
        <header className={styles.historyHeading}>
          <h2 id="notification-history-title" className="font-display text-lg font-semibold">Notification History</h2>
          {!unavailable && <p className="text-sm text-foreground-muted">{numberFormat.format(filteredCount)} notification{filteredCount === 1 ? "" : "s"}</p>}
        </header>
        {loading && <p role="status" className={styles.historyState}>Loading notifications…</p>}
        {error && <p role="alert" className={`${styles.historyState} text-danger`}>{error}</p>}
        {!unavailable && rows.length === 0 && <p role="status" className={styles.historyState}>{counts.total ? "No notifications match your filters." : "No notifications yet."}</p>}
        {!unavailable && rows.length > 0 && (
          <>
            <HistoryTable rows={rows} canOpenCases={canOpenCases} />
            <Pagination {...{ filteredCount, pageStart, pageEnd, pageSize, pageSizeOptions, currentPage, totalPages, onPageSizeChange, onPrevious, onNext }} />
          </>
        )}
      </section>
    </div>
  );
}
