"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiFetch } from "@/lib/apiClient";
import StatCard from "@/components/StatCard";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import Icon from "@/components/Icon";
import { barCursorFill, CASE_STATUS_COLORS, tooltipStyle } from "@/lib/chartTheme";
import styles from "./SecretaryOverview.module.css";

const hearingTypes = ["Pangkat conciliation", "Pangkat Hearing"];
const date = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeZone: "Asia/Manila" });
const hearingDate = new Intl.DateTimeFormat("en-PH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila" });
const dayMs = 86400000;
const manilaDay = (value) => Math.floor((value + 8 * 3600000) / dayMs);
const closed = (record) => record.status === "Closed" || record.workflow_stage === "Closed";

function summarize(cases, now) {
  const byStatus = new Map();
  const upcoming = [];
  const attention = [];
  let ongoing = 0;
  let settled = 0;
  for (const record of cases) {
    const status = record.status || "Status not recorded";
    byStatus.set(status, (byStatus.get(status) ?? 0) + 1);
    const settlement = (record.status_logs ?? []).filter(({ outcome }) =>
      ["Settlement reached", "Settlement complied", "Settlement repudiated"].includes(outcome))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
    if (settlement ? settlement.outcome !== "Settlement repudiated"
      : record.status === "Settlement monitoring" || record.workflow_stage === "Settlement monitoring") settled++;
    if (closed(record)) continue;
    const conciliation = record.type === "Lupon" && record.workflow_stage === "Pangkat conciliation";
    if (conciliation) ongoing++;
    const hearings = (record.hearings ?? []).filter((hearing) => hearingTypes.includes(hearing.type));
    if (record.type === "Lupon" && ["Pangkat formation", "Pangkat conciliation"].includes(record.workflow_stage)) {
      for (const hearing of hearings) {
        if (hearing.status === "Scheduled" && Date.parse(hearing.scheduled_at) >= now) upcoming.push({ record, hearing });
      }
    }
    const verifiedHearings = hearings.filter((hearing) => {
      const meeting = Date.parse(hearing.scheduled_at);
      return ["Scheduled", "Completed"].includes(hearing.status) && meeting <= now && hearing.attendance?.some((entry) =>
        entry.complaint_id === record.id && entry.complainant_attendance === "Present"
        && entry.respondent_attendance === "Present" && Date.parse(entry.created_at) >= meeting && Date.parse(entry.created_at) <= now);
    });
    const first = Math.min(...verifiedHearings.map((hearing) => Date.parse(hearing.scheduled_at)));
    const daysLeft = conciliation && Number.isFinite(first) ? manilaDay(first) + 15 - manilaDay(now) : null;
    const formation = record.type === "Lupon" && record.workflow_stage === "Pangkat formation";
    const needsHearing = (conciliation || formation) && record.pangkatPosition === "chairperson"
      && !hearings.some(({ status }) => status === "Scheduled" || status === "Completed");
    const needsAttendance = conciliation && record.pangkatPosition === "secretary" && hearings.some((hearing) =>
      ["Scheduled", "Completed"].includes(hearing.status) && Date.parse(hearing.scheduled_at) <= now
      && !hearing.attendance?.some(({ complaint_id }) => complaint_id === record.id));
    if (needsHearing || needsAttendance || (daysLeft !== null && daysLeft <= 5)) {
      attention.push({ record, daysLeft, action: needsHearing ? "Schedule a Pangkat hearing" : needsAttendance ? "Record hearing attendance" : null });
    }
  }
  const manilaNow = new Date(now + 8 * 3600000);
  const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "UTC" });
  const perMonth = Array.from({ length: 6 }, (_, index) => {
    const start = new Date(Date.UTC(manilaNow.getUTCFullYear(), manilaNow.getUTCMonth() - 5 + index, 1));
    const month = start.toISOString().slice(0, 7);
    const count = cases.filter(({ assignedAt }) => {
      const assigned = Date.parse(assignedAt);
      return Number.isFinite(assigned) && assigned <= now
        && new Date(assigned + 8 * 3600000).toISOString().startsWith(month);
    }).length;
    return { label: monthLabel.format(start), count };
  });
  return {
    ongoing, settled, perMonth, byStatus: [...byStatus],
    upcoming: upcoming.sort((a, b) => Date.parse(a.hearing.scheduled_at) - Date.parse(b.hearing.scheduled_at)),
    attention: attention.sort((a, b) => (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity)),
  };
}

function Panel({ title, note, link, children }) {
  return <section className={`admin-panel ${styles.card} min-w-0 p-[20px]`}>
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {link && <Link href={link} className="text-sm font-semibold text-primary hover:underline">View All &rarr;</Link>}
    </div>
    {note && <p className="mt-1 text-xs text-foreground-muted">{note}</p>}
    {children}
  </section>;
}

function CaseRows({ items, empty, emptyIcon }) {
  return items.length ? <ul className="mt-2 divide-y divide-border">
    {items.slice(0, 5).map(({ record, key, detail, extra }) => (
      <li key={key ?? record.id}>
        <Link href={`/dashboard/cases/${record.id}`} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded px-1 py-2 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary">
          <span className="min-w-0">
            <span className="block whitespace-nowrap font-semibold text-primary">{record.reference_number || "Case reference not recorded"}</span>
            <span className="block [overflow-wrap:anywhere]">{record.title}</span>
            {detail && <span className="block text-xs text-foreground-muted">{detail}</span>}
          </span>
          {extra}
        </Link>
      </li>
    ))}
  </ul> : <EmptyState icon={emptyIcon}>{empty}</EmptyState>;
}

function EmptyState({ children, icon }) {
  return <p className="mt-2 flex items-start gap-2 text-sm text-foreground-muted">
    {icon && <Icon name={icon} className="mt-0.5 size-4 shrink-0" />}{children}
  </p>;
}

export default function LuponOverview() {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    apiFetch("/complaints?dashboard=true").then((cases) => {
      if (active) setResult({ cases, now: Date.now() });
    }).catch(() => { if (active) setResult({ error: true }); });
    return () => { active = false; };
  }, [attempt]);

  const cases = result?.cases;
  const overview = cases && summarize(cases, result.now);
  return <div className={styles.overview}>
    <section className={`admin-panel ${styles.card} ${styles.quickActions}`} aria-label="Quick Actions">
      <h2 className="font-display text-lg font-semibold">Quick Actions</h2>
      <div className="flex flex-wrap gap-2">
        <Link href="/dashboard/cases" className={`admin-button admin-button-primary ${styles.action} ${styles.primary}`}><Icon name="clipboard-list" />View Assigned Cases</Link>
        <Link href="/dashboard/schedules" className={`admin-button admin-button-secondary ${styles.action}`}><Icon name="calendar" />View Hearing Schedule</Link>
      </div>
    </section>
    {!result && <p role="status">Loading assigned cases&hellip;</p>}
    {result?.error && <div role="alert" className="admin-panel p-4">
      <p className="text-danger">Could not load your assigned cases.</p>
      <button type="button" className="admin-button admin-button-secondary mt-2"
        onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Retry</button>
    </div>}
    {overview && <>
      <div className={styles.metrics} aria-label="Assignment Summary">
        <StatCard admin label="Assigned Cases" value={cases.length} icon="clipboard-list" />
        <StatCard admin label="Upcoming Hearings" value={overview.upcoming.length} icon="calendar" />
        <StatCard admin label="Ongoing Conciliation" value={overview.ongoing} icon="info" color="brass" />
        <StatCard admin label="Settled Cases" value={overview.settled} icon="check-circle" color="accent" />
      </div>
      <div className={`${styles.columns} items-start`}>
        <div className="grid min-w-0 gap-[16px]">
          <Panel title="Assigned Cases by Month" note="Latest assignment dates over the last six months">
            <div className="mt-2 h-48 min-w-0" aria-label="Monthly assignment counts">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart data={overview.perMonth} margin={{ top: 20, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                  <CartesianGrid vertical={false} stroke="#e5dfd3" />
                  <XAxis dataKey="label" interval={0} tickLine={false} tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} domain={[0, Math.max(1, ...overview.perMonth.map(({ count }) => count))]} width={36} tickLine={false} tick={{ fontSize: 12 }} />
                  <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
                  <Bar dataKey="count" name="Assigned Cases" fill="#0038A8" radius={[4, 4, 0, 0]} maxBarSize={44} minPointSize={1} isAnimationActive={false}>
                    <LabelList dataKey="count" position="top" fill="#1e2a3f" fontSize={13} fontWeight={700} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="sr-only">{overview.perMonth.map(({ label, count }) => `${label}: ${count}`).join(", ")}</p>
          </Panel>
          <Panel title="Recent Assigned Cases" link="/dashboard/cases">
            <CaseRows empty="No case assignments have been recorded for your account." items={cases
              .filter((record) => Number.isFinite(Date.parse(record.assignedAt)))
              .map((record) => ({ record, detail: date.format(new Date(record.assignedAt)), extra: <SecretaryCaseStatus status={record.status} /> }))} />
          </Panel>
        </div>
        <div className="grid min-w-0 gap-[16px]">
          <Panel title="Assigned Cases by Status">
            {overview.byStatus.length ? <ul className="mt-3 grid gap-2">
              {overview.byStatus.map(([status, count]) => <li key={status} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
                <span className="[overflow-wrap:anywhere]">{status}</span><strong>{count}</strong>
                <span className="col-span-2 h-2 rounded bg-primary-light"><span className="block h-full rounded" style={{ width: `${count / cases.length * 100}%`, backgroundColor: Object.hasOwn(CASE_STATUS_COLORS, status) ? CASE_STATUS_COLORS[status] : "#786956" }} /></span>
              </li>)}
            </ul> : <EmptyState>No case statuses to show.</EmptyState>}
          </Panel>
          <Panel title="Upcoming Hearings" note="Scheduled conciliation hearings for your assignments. Times in Asia/Manila.">
            <CaseRows emptyIcon="calendar" empty="No upcoming conciliation hearings for your assigned cases." items={overview.upcoming
              .map(({ record, hearing }) => ({ record, key: hearing.id, detail: hearingDate.format(new Date(hearing.scheduled_at)) }))} />
          </Panel>
          <Panel title="Cases Requiring Attention" note="Pending Pangkat actions and verified initial conciliation periods. Extensions are not tracked.">
            <CaseRows empty="No pending actions or verified deadlines are due soon." items={overview.attention.map(({ record, daysLeft, action }) => ({
              record, detail: action || record.workflow_stage,
              extra: daysLeft !== null && daysLeft <= 5 ? <span className={`stamp ${daysLeft < 0 ? "text-danger" : "text-warning"}`}>
                {daysLeft < 0 ? "Initial period elapsed" : daysLeft === 0 ? "Initial period ends today" : `${daysLeft} days left in initial period`}
              </span> : null,
            }))} />
          </Panel>
        </div>
      </div>
    </>}
  </div>;
}
