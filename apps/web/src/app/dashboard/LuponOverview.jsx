"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiFetch } from "@/lib/apiClient";
import StatCard from "@/components/StatCard";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import Icon from "@/components/Icon";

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
  return <section className="admin-panel min-w-0 p-4">
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      {link && <Link href={link} className="text-sm font-semibold text-primary hover:underline">View All &rarr;</Link>}
    </div>
    {note && <p className="mt-1 text-xs text-foreground-muted">{note}</p>}
    {children}
  </section>;
}

function CaseRows({ items, empty }) {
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
  </ul> : <p className="mt-3 rounded bg-muted px-3 py-2 text-sm text-foreground-muted">{empty}</p>;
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
  return <div className="grid min-w-0 gap-4">
    <section className="admin-panel flex flex-wrap items-center justify-between gap-3 p-4" aria-label="Quick Actions">
      <h2 className="font-display text-lg font-semibold">Quick Actions</h2>
      <div className="flex flex-wrap gap-2">
        <Link href="/dashboard/cases" className="admin-button admin-button-primary"><Icon name="clipboard-list" />View Assigned Cases</Link>
        <Link href="/dashboard/schedules" className="admin-button admin-button-secondary"><Icon name="calendar" />View Hearing Schedule</Link>
      </div>
    </section>
    {!result && <p role="status">Loading assigned cases&hellip;</p>}
    {result?.error && <div role="alert" className="admin-panel p-4">
      <p className="text-danger">Could not load your assigned cases.</p>
      <button type="button" className="admin-button admin-button-secondary mt-2"
        onClick={() => { setResult(null); setAttempt(attempt + 1); }}>Retry</button>
    </div>}
    {overview && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Assigned Cases" value={cases.length} icon="clipboard-list" />
        <StatCard label="Upcoming Hearings" value={overview.upcoming.length} icon="calendar" />
        <StatCard label="Ongoing Conciliation" value={overview.ongoing} icon="info" color="brass" />
        <StatCard label="Settled Cases" value={overview.settled} icon="check-circle" color="accent" subtitle="Recorded settlements" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Assigned Cases by Month" note="Latest assignment dates over the last six months">
          {overview.perMonth.some(({ count }) => count > 0) ? <div className="mt-2 h-48 min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview.perMonth} margin={{ top: 6, right: 8, left: 0, bottom: 0 }} accessibilityLayer>
                <CartesianGrid vertical={false} stroke="#e5dfd3" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} width={28} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Assigned cases" fill="#0038A8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div> : <p className="mt-3 text-sm text-foreground-muted">No recorded assignments in this period.</p>}
        </Panel>
        <Panel title="Assigned Cases by Status">
          {overview.byStatus.length ? <ul className="mt-3 grid gap-2">
            {overview.byStatus.map(([status, count]) => <li key={status} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
              <span className="[overflow-wrap:anywhere]">{status}</span><strong>{count}</strong>
              <span className="col-span-2 h-2 rounded bg-primary-light"><span className="block h-full rounded" style={{ width: `${count / cases.length * 100}%`, backgroundColor: ["Closed", "Settled"].includes(status) ? "#3f6b4b" : "#0038A8" }} /></span>
            </li>)}
          </ul> : <p className="mt-3 text-sm text-foreground-muted">No case statuses to show.</p>}
        </Panel>
        <Panel title="Recent Assigned Cases" link="/dashboard/cases">
          <CaseRows empty="No case assignments have been recorded for your account." items={cases
            .filter((record) => Number.isFinite(Date.parse(record.assignedAt)))
            .map((record) => ({ record, detail: date.format(new Date(record.assignedAt)), extra: <SecretaryCaseStatus status={record.status} /> }))} />
        </Panel>
        <Panel title="Upcoming Hearings" note="Scheduled conciliation hearings for your assignments. Times in Asia/Manila.">
          <CaseRows empty="No upcoming conciliation hearings for your assigned cases." items={overview.upcoming
            .map(({ record, hearing }) => ({ record, key: hearing.id, detail: hearingDate.format(new Date(hearing.scheduled_at)) }))} />
        </Panel>
      </div>
      <Panel title="Cases Requiring Attention" note="Pending Pangkat actions and verified initial conciliation periods. Extensions are not tracked.">
        <CaseRows empty="No pending actions or verified deadlines are due soon." items={overview.attention.map(({ record, daysLeft, action }) => ({
          record, detail: action || record.workflow_stage,
          extra: daysLeft !== null && daysLeft <= 5 ? <span className={`stamp ${daysLeft < 0 ? "text-danger" : "text-warning"}`}>
            {daysLeft < 0 ? "Initial period elapsed" : daysLeft === 0 ? "Initial period ends today" : `${daysLeft} days left in initial period`}
          </span> : null,
        }))} />
      </Panel>
    </>}
  </div>;
}
