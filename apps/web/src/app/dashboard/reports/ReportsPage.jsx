"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import ReportOverview from "./ReportOverview";
import { SECRETARY_REPORT_BREAKDOWNS, PUNONG_REPORT_BREAKDOWNS, reportTimestamp } from "./secretaryReport";

const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
const DEFAULT_FILTERS = { dateFrom: "", dateTo: "", filedBy: "", search: "", status: "All", type: "All" };
const manilaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });

function csvCell(cell) {
  const value = String(cell ?? "");
  const safe = /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/u.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function monthlyTimeline(counts, { dateFrom, dateTo }) {
  if (!counts || typeof counts !== "object" || Array.isArray(counts)
    || Object.entries(counts).some(([month, count]) =>
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !Number.isSafeInteger(count) || count < 0)) {
    throw new Error("The report API returned an invalid filing month breakdown.");
  }
  const months = Object.keys(counts).sort();
  if (!months.length) return {};
  const first = dateFrom.slice(0, 7) || months[0];
  const last = dateTo.slice(0, 7) || months.at(-1);
  if (!first || !last) return {};

  const [startYear, startMonth] = first.split("-").map(Number);
  const [endYear, endMonth] = last.split("-").map(Number);
  const timeline = {};
  for (let month = startYear * 12 + startMonth - 1; month < endYear * 12 + endMonth; month++) {
    const key = `${String(Math.floor(month / 12)).padStart(4, "0")}-${String(month % 12 + 1).padStart(2, "0")}`;
    timeline[key] = counts[key] ?? 0;
  }
  return timeline;
}

export default function ReportsPage() {
  const profile = useCurrentProfile();
  const isSecretary = profile?.role === "secretary";
  const isPunong = profile?.role === "punong";
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState(DEFAULT_FILTERS);
  const [summary, setSummary] = useState(null);
  const [barangay, setBarangay] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [requestedFilters, setRequestedFilters] = useState(DEFAULT_FILTERS);
  const [generatedAt, setGeneratedAt] = useState(null);
  const [invalidRange, setInvalidRange] = useState(false);
  const requestLifecycle = useRef({ id: 0 });

  useEffect(() => {
    apiFetch("/settings/public")
      .then(setBarangay)
      .catch(() => {});
  }, []);

  async function load(selection = filters) {
    const requestId = ++requestLifecycle.current.id;
    if (selection.dateFrom && selection.dateTo && selection.dateFrom > selection.dateTo) {
      setError("Filed To must be on or after Filed From.");
      setInvalidRange(true);
      setLoading(false);
      return;
    }
    setInvalidRange(false);
    setLoading(true);
    setError("");
    setRequestedFilters(selection);
    try {
      const params = new URLSearchParams();
      if (selection.dateFrom) params.set("dateFrom", selection.dateFrom);
      if (selection.dateTo) params.set("dateTo", selection.dateTo);
      if (selection.filedBy) params.set("filedBy", selection.filedBy);
      if (selection.search) params.set("search", selection.search);
      if (selection.status && selection.status !== "All") params.set("status", selection.status);
      if (selection.type && selection.type !== "All") params.set("type", selection.type);
      const data = await apiFetch(`/reports/summary?${params.toString()}`);
      if (requestId !== requestLifecycle.current.id) return;
      setSummary(isSecretary ? data : { ...data, byMonth: monthlyTimeline(data.byMonth, selection) });
      setAppliedFilters(selection);
      setGeneratedAt(new Date());
    } catch (err) {
      if (requestId === requestLifecycle.current.id) setError(err.message);
    } finally {
      if (requestId === requestLifecycle.current.id) setLoading(false);
    }
  }

  function resetFilters() {
    setFilters(DEFAULT_FILTERS);
    load(DEFAULT_FILTERS);
  }

  useEffect(() => {
    const lifecycle = requestLifecycle.current;
    let active = true;
    queueMicrotask(() => { if (active) load(DEFAULT_FILTERS); });
    return () => {
      active = false;
      lifecycle.id++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const closureRate = summary?.total ? Math.round((summary.closed / summary.total) * 100) : 0;
  function exportCsv() {
    if (!summary || loading || error) return;
    const localBreakdowns = isPunong ? PUNONG_REPORT_BREAKDOWNS : SECRETARY_REPORT_BREAKDOWNS;
    const rows = isSecretary || isPunong ? [
      ["Case Report", barangay.barangay_name || "Barangay"],
      ["Generated (Asia/Manila)", reportTimestamp.format(generatedAt)],
      ["Filed From", appliedFilters.dateFrom || "Any date"],
      ["Filed To", appliedFilters.dateTo || "Any date"],
      ["Case Type", appliedFilters.type],
      ["Status Filter", appliedFilters.status],
      ["Search by Title or Reference", appliedFilters.search || "Any case"],
      ["Filed By", appliedFilters.filedByLabel || "Any staff member"],
      [], ["Metric", "Value"],
      ["Total Cases", summary.total], [isPunong ? "Active Cases" : "Non-Closed Cases", summary.active],
      ["Closed Cases", summary.closed], ["Case Closure Rate", `${closureRate}%`],
      ...localBreakdowns.flatMap(([title, key]) => [[], [title, "Cases"], ...Object.entries(summary[key] || {})]),
    ] : [
      ["Generated (Asia/Manila)", manilaDate.format(generatedAt)],
      ["Filed From", appliedFilters.dateFrom || "Any date"],
      ["Filed To", appliedFilters.dateTo || "Any date"],
      ["Case Type", appliedFilters.type],
      ["Status Filter", appliedFilters.status],
      ["Case Reference", appliedFilters.search || "Any reference"],
      ["Filed By", appliedFilters.filedByLabel || "Any staff member"],
      [],
      ["Metric", "Value"],
      ["Total Cases", summary.total],
      ["Active", summary.active],
      ["Closed", summary.closed],
      ["Case Closure Rate", `${closureRate}%`],
      [],
      ["By Status"],
      ...Object.entries(summary.byStatus),
      [],
      ["By Type"],
      ...Object.entries(summary.byType),
      [],
      ["By Category"],
      ...Object.entries(summary.byCategory || {}),
      [],
      ["By Priority"],
      ...Object.entries(summary.byPriority || {}),
      [],
      ["By Lupon Member"],
      ...Object.entries(summary.byLupon || {}),
      [], ["Cases Filed per Month (Asia/Manila)"], ...Object.entries(summary.byMonth || {}),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `case-report-${(isSecretary || isPunong ? manilaDate.format(generatedAt) : new Date().toISOString().slice(0, 10))}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <ReportOverview
      secretary={isSecretary}
      punong={isPunong}
      filters={filters}
      setFilters={setFilters}
      appliedFilters={appliedFilters}
      staffRoles={STAFF_ROLES}
      summary={summary}
      barangay={barangay}
      closureRate={closureRate}
      admin={profile?.role === "admin"}
      generatedAt={generatedAt}
      error={error}
      loading={loading}
      onApply={() => load(filters)}
      onRetry={invalidRange ? undefined : () => load(requestedFilters)}
      onReset={resetFilters}
      onExport={exportCsv}
    />
  );
}
