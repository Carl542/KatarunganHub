"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import CaseBreakdownChart from "@/components/CaseBreakdownChart";
import { CHART_COLORS } from "@/components/DonutChart";
import Icon from "@/components/Icon";
import StatCard from "@/components/StatCard";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { barCursorFill, CASE_STATUS_COLORS, tooltipStyle } from "@/lib/chartTheme";
import { apiFetch } from "@/lib/apiClient";
import { PUNONG_CASES_API, SECRETARY_CASES_API, punongCaseGroup, summarizeSecretaryCases } from "@/lib/secretaryCaseSummary";
import styles from "./SecretaryOverview.module.css";

const CASES_URL = "/dashboard/cases";
const SCHEDULES_URL = "/dashboard/schedules";
const hearingTime = new Intl.DateTimeFormat("en-PH", {
  month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Manila",
});
const deadlineDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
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
                <span className={styles.rowBadge}><SecretaryCaseStatus status={record.status} /></span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function SchedulePanel({ schedules, punong }) {
  return (
    <Panel title="Upcoming Hearings" action={<Action href={SCHEDULES_URL}>View Calendar <Icon name="arrow-right" /></Action>}>
      {schedules.length === 0 ? <p className={styles.empty}>{punong ? <span className="flex items-center gap-2 text-sm">
        <Icon name="calendar" className="size-4 shrink-0 text-primary" /> No upcoming hearings.
      </span> : "Nothing scheduled."}</p> : (
        <ul className={styles.list}>
          {schedules.map((schedule) => (
            <li key={schedule.id}>
              <Link href={`${CASES_URL}/${schedule.complaint_id}`} className={styles.rowLink}>
                <span className="min-w-0">
                  <span className="block font-medium">{schedule.type}</span>
                  <span className="ref-number block text-xs text-foreground-muted">{schedule.reference_number}</span>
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

function AttentionPanel({ cases }) {
  return (
    <Panel title="Cases Requiring Attention">
      <p className={styles.panelNote}>Mediation deadlines within five days or overdue, based on recorded first meetings.</p>
      {cases.length === 0 ? <p className={styles.empty}>No verified deadlines are due soon or overdue.</p> : (
        <ul className={styles.list}>
          {cases.map((record) => (
            <li key={record.id}>
              <Link href={`${CASES_URL}/${record.id}`} className={styles.rowLink}>
                <span className="min-w-0">
                  <span className="ref-number block font-semibold text-primary">{record.reference_number}</span>
                  <time dateTime={record.deadline} className="block text-xs text-foreground-muted">Due {deadlineDate.format(new Date(record.deadline))}</time>
                </span>
                <span className={`${styles.badge} ${record.daysLeft < 0 ? styles.overdue : styles.active}`}>
                  {record.daysLeft < 0 ? "Overdue" : record.daysLeft === 0 ? "Due today" : `Due in ${record.daysLeft} day${record.daysLeft === 1 ? "" : "s"}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function CaseOverview({ role = "secretary" }) {
  const punong = role === "punong";
  const endpoint = punong ? PUNONG_CASES_API : SECRETARY_CASES_API;
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    apiFetch(`${endpoint}?hearings=true`)
      .then((cases) => { if (current) setResult({ cases }); })
      .catch(() => { if (current) setResult({ error: true }); });
    return () => { current = false; };
  }, [attempt, endpoint]);

  if (!result) return <p role="status" className="text-foreground-muted">Loading overview…</p>;
  if (result.error) return <div role="alert" className={styles.classificationNote}>
    <span>Could not load the {punong ? "Punong Barangay" : "Secretary"} Dashboard.</span>
    <button type="button" className="admin-button admin-button-secondary" onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Retry</button>
  </div>;

  const { total, counts, byStatus, perMonth, recentCases, upcoming, attention } = summarizeSecretaryCases(
    result.cases, undefined, punong ? punongCaseGroup : undefined,
  );
  const statusColors = Object.keys(byStatus).map((status, index) =>
    Object.hasOwn(CASE_STATUS_COLORS, status) ? CASE_STATUS_COLORS[status] : CHART_COLORS[index % CHART_COLORS.length]);

  return (
    <div className={styles.overview}>
      <section className={`admin-panel ${styles.card} ${styles.quickActions}`} aria-labelledby="case-quick-actions">
        {punong ? <div>
          <h2 id="case-quick-actions" className="font-display text-lg font-semibold">Quick Actions</h2>
          <p className="mt-1 text-sm text-foreground-muted">Schedule a hearing or open the Lupon Directory.</p>
        </div> : <h2 id="case-quick-actions" className="font-display text-lg font-semibold">Quick Actions</h2>}
        <div className={styles.actions}>
          {!punong && <Action href={`${CASES_URL}/register`} primary icon="plus">Register New Case</Action>}
          <Action href={punong ? `${SCHEDULES_URL}?new=1` : SCHEDULES_URL} primary={punong} icon="calendar">Schedule Hearing</Action>
          <Action href="/dashboard/lupon-members" icon="users">Lupon Directory</Action>
        </div>
      </section>

      <section aria-label="Case totals">
        <div className={styles.metrics}>
          <StatCard admin label="Total Cases" value={total} href={CASES_URL} icon="clipboard-list" color="primary" />
          <StatCard admin label="New Cases" value={counts.new} href={`${CASES_URL}?group=new`} icon="file-text" color="primary" />
          <StatCard admin label="Ongoing Cases" value={counts.ongoing} href={`${CASES_URL}?group=ongoing`} icon="info" color="brass" />
          <StatCard admin label="Closed Cases" value={counts.closed} href={`${CASES_URL}?group=closed`} icon="check-circle" color="accent" />
        </div>
        {counts.unclassified > 0 && (
          <p className={styles.classificationNote}>
            <Icon name="info" className="mt-0.5 size-4 shrink-0 text-primary" />
            <span><Link href={`${CASES_URL}?group=unclassified`} className="font-semibold text-primary underline">{counts.unclassified} unclassified {counts.unclassified === 1 ? "case" : "cases"}</Link> included in Total Cases. Their recorded status needs review.</span>
          </p>
        )}
      </section>

      <div className={styles.columns}>
        <MonthlyCases rows={perMonth} />
        <div className={styles.statusChart}>
          <CaseBreakdownChart title="Cases by Status" subtitle="Current status for all cases." data={byStatus} centerTotal={total} colors={statusColors} deltaValue={null} layout={statusLayout} showPercentages={punong} />
        </div>
      </div>

      <div className={styles.casePanels}>
        <RecentCases cases={recentCases} />
        <div className={styles.followUpPanels}>
          <SchedulePanel schedules={upcoming} punong={punong} />
          <AttentionPanel cases={attention} />
        </div>
      </div>
    </div>
  );
}
