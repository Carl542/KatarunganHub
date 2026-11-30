import Link from "next/link";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import CaseBreakdownChart from "@/components/CaseBreakdownChart";
import { CHART_COLORS } from "@/components/DonutChart";
import Icon from "@/components/Icon";
import StatCard from "@/components/StatCard";
import { barCursorFill, tooltipStyle } from "@/lib/chartTheme";
import styles from "./SecretaryOverview.module.css";

const CASES_URL = "/dashboard/cases";
const SCHEDULES_URL = "/dashboard/schedules";
const STATUS_COLORS = {
  New: "#0038a8",
  Active: "#c9a227",
  "Under Mediation": "#3f6b4b",
  "Under Conciliation": "#356d88",
  Settled: "#577653",
  Closed: "#c8102e",
  "Settlement monitoring": "#786956",
  "Proper disposition": "#9c6b1f",
};
const badgeStyles = {
  New: styles.new,
  Active: styles.active,
  "Under Mediation": styles.mediation,
  "Under Conciliation": styles.conciliation,
  Settled: styles.mediation,
  Closed: styles.mediation,
  "Settlement monitoring": styles.neutral,
  "Proper disposition": styles.active,
};
const hearingTime = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});
const statusLayout = {
  body: styles.statusLayout,
  plot: styles.statusPlot,
  legend: styles.statusLegend,
  legendItem: styles.statusLegendItem,
  emptyRing: styles.emptyRing,
};

function Action({ href, icon, primary = false, children }) {
  return (
    <Link href={href} className={`admin-button ${styles.action} ${primary ? `admin-button-primary ${styles.primary}` : "admin-button-secondary"}`}>
      {icon && <Icon name={icon} />}{children}
    </Link>
  );
}

function Panel({ title, action, children }) {
  return (
    <section className={`admin-panel ${styles.card}`}>
      <div className={styles.panelHeader}>
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function MonthlyCases({ rows }) {
  const maxCount = Math.max(1, ...rows.map(({ count }) => count));
  const targetStep = Math.max(1, maxCount / 4);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = [1, 2, 5, 10].map((multiplier) => multiplier * magnitude).find((value) => value >= targetStep);
  const intervals = Math.ceil(maxCount / step);
  const ticks = Array.from({ length: intervals + 1 }, (_, index) => index * step);

  return (
    <section className={`admin-panel ${styles.card} ${styles.monthly}`}>
      <h2 className="font-display text-lg font-semibold">Cases per Month</h2>
      <p className="mt-1 text-sm text-foreground-muted">Case filings in the last six months.</p>
      <div className={styles.monthlyPlot}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart accessibilityLayer data={rows} margin={{ top: 18, right: 6, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#e5dfd3" vertical={false} />
            <XAxis dataKey="label" interval={0} height={24} tickLine={false} tick={{ fontSize: 12, fill: "#786956" }} />
            <YAxis allowDecimals={false} domain={[0, intervals * step]} ticks={ticks} interval={0} width={Math.max(32, String(intervals * step).length * 7 + 10)} tickLine={false} tick={{ fontSize: 12, fill: "#786956" }} />
            <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
            <Bar dataKey="count" name="Cases filed" fill="#0038a8" radius={[4, 4, 0, 0]} maxBarSize={44} minPointSize={1} isAnimationActive={false}>
              <LabelList dataKey="count" position="top" fill="#1e2a3f" fontSize={13} fontWeight={700} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
        <p className="sr-only">{rows.map(({ label, count }) => `${label}: ${count}`).join(", ")}</p>
      </div>
    </section>
  );
}

function RecentCases({ cases }) {
  return (
    <Panel title="Recent Cases" action={<Action href={CASES_URL}>View All <Icon name="arrow-right" /></Action>}>
      {cases.length === 0 ? <p className={styles.empty}>No cases yet.</p> : (
        <ul className={styles.list}>
          {cases.map((record) => (
            <li key={record.id}>
              <Link href={`${CASES_URL}/${record.id}`} className={styles.rowLink}>
                <span className="min-w-0">
                  <span className="ref-number block font-semibold text-primary">{record.reference_number}</span>
                  <span className="mt-0.5 block text-foreground-muted">{record.title}</span>
                </span>
                <span className={`${styles.badge} ${badgeStyles[record.status] || styles.neutral}`}>{record.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SchedulePanel({ schedules }) {
  return (
    <Panel title="Upcoming Mediation Schedule" action={<Action href={SCHEDULES_URL}>View calendar <Icon name="arrow-right" /></Action>}>
      {schedules.length === 0 ? <p className={styles.empty}>Nothing scheduled.</p> : (
        <ul className={styles.list}>
          {schedules.map((schedule) => (
            <li key={schedule.id}>
              <Link href={`${CASES_URL}/${schedule.complaint_id}`} className={styles.rowLink}>
                <span className="min-w-0">
                  <span className="block font-medium">{schedule.type}</span>
                  {schedule.complaint?.reference_number && <span className="ref-number block text-xs text-foreground-muted">{schedule.complaint.reference_number}</span>}
                </span>
                <time dateTime={schedule.scheduled_at} className="text-xs text-foreground-muted">{hearingTime.format(new Date(schedule.scheduled_at))}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PriorityPanel({ cases }) {
  return (
    <Panel title="Priority Cases" action={<span className="text-xs text-foreground-muted" title="Statutory mediation period under RA 7160 Sec. 410">15-day KP deadline</span>}>
      {cases.length === 0 ? <p className={styles.empty}>No active cases.</p> : (
        <ul className={styles.list}>
          {cases.map((record) => (
            <li key={record.id}>
              <Link href={`${CASES_URL}/${record.id}`} className={styles.rowLink}>
                <span className="ref-number min-w-0 font-semibold text-primary">{record.reference_number}</span>
                <span className={`${styles.badge} ${record.daysLeft <= 2 ? styles.closed : record.daysLeft <= 5 ? styles.active : styles.neutral}`}>
                  {record.daysLeft < 0 ? "Overdue" : `${record.daysLeft} day${record.daysLeft === 1 ? "" : "s"} left`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function SecretaryOverview({ total, pending, inProgress, resolved, byStatus, perMonth, recentCases, upcoming, priority }) {
  const otherStatuses = total - pending - inProgress - resolved;
  const statusColors = Object.keys(byStatus).map((status, index) => STATUS_COLORS[status] || CHART_COLORS[index % CHART_COLORS.length]);

  return (
    <div className={styles.overview}>
      <section className={`admin-panel ${styles.card} ${styles.quickActions}`} aria-labelledby="secretary-quick-actions">
        <h2 id="secretary-quick-actions" className="font-display text-lg font-semibold">Quick Actions</h2>
        <div className={styles.actions}>
          <Action href={`${CASES_URL}/register`} primary icon="plus">Register New Case</Action>
          <Action href={SCHEDULES_URL} icon="calendar">Schedule Hearing</Action>
          <Action href="/dashboard/lupon-members" icon="users">Lupon Directory</Action>
        </div>
      </section>

      <section aria-label="Case totals">
        <div className={styles.metrics}>
          <StatCard admin label="Total Cases" value={total} href={CASES_URL} icon="clipboard-list" color="primary" />
          <StatCard admin label="Pending Cases" value={pending} href={CASES_URL} icon="file-text" color="warning" />
          <StatCard admin label="In Progress" value={inProgress} href={CASES_URL} icon="info" color="brass" />
          <StatCard admin label="Resolved Cases" value={resolved} href={CASES_URL} icon="check-circle" color="accent" />
        </div>
        {otherStatuses > 0 && (
          <p className={styles.classificationNote}>
            <Icon name="info" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span><strong>{otherStatuses} {otherStatuses === 1 ? "case is" : "cases are"}</strong> included in Total Cases but fall outside Pending, In Progress, and Resolved.</span>
          </p>
        )}
      </section>

      <div className={styles.columns}>
        <MonthlyCases rows={perMonth} />
        <div className={styles.statusChart}>
          <CaseBreakdownChart title="Cases by Status" subtitle="Current status for all cases." data={byStatus} centerTotal={total} colors={statusColors} deltaValue={null} layout={statusLayout} />
        </div>
      </div>

      <div className={styles.casePanels}>
        <RecentCases cases={recentCases} />
        <div className={styles.followUpPanels}>
          <SchedulePanel schedules={upcoming} />
          <PriorityPanel cases={priority} />
        </div>
      </div>
    </div>
  );
}
