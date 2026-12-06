"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { BarChart, Bar, Cell, XAxis, YAxis, Tooltip, ResponsiveContainer } from "recharts";
import DonutChart, { CHART_COLORS } from "@/components/DonutChart";
import UserPicker from "@/components/UserPicker";
import StatCard from "@/components/StatCard";
import { tooltipStyle, barCursorFill } from "@/lib/chartTheme";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import ReportOverview, { ReportCharts } from "./ReportOverview";
import { SECRETARY_REPORT_BREAKDOWNS, reportTimestamp } from "./secretaryReport";

const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
const DEFAULT_FILTERS = { dateFrom: "", dateTo: "", filedBy: "", search: "", status: "All", type: "All" };
const manilaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });

function csvCell(cell) {
  const value = String(cell ?? "");
  const safe = /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]|^[\t\r\n]/u.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toChartData(obj) {
  return Object.entries(obj).map(([name, value]) => ({ name, value }));
}

function monthlyTimeline(counts, { dateFrom, dateTo }) {
  if (!counts) return {};
  const months = Object.keys(counts).sort();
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
  const isAdmin = profile?.role === "admin";
  const isSecretary = profile?.role === "secretary";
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
    if ((isAdmin || isSecretary) && selection.dateFrom && selection.dateTo && selection.dateFrom > selection.dateTo) {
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
      setSummary(isAdmin ? { ...data, byMonth: monthlyTimeline(data.byMonth, selection) } : data);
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
  const byTypeRows = summary ? toChartData(summary.byType) : [];
  const byLuponRows = summary ? toChartData(summary.byLupon || {}) : [];
  const byProponentRows = summary ? toChartData(summary.byProponent || {}) : [];

  function exportCsv() {
    if (!summary || ((isAdmin || isSecretary) && (loading || error))) return;
    const includeProponents = !isAdmin && summary.byProponent;
    const rows = isSecretary ? [
      ["Case Report", barangay.barangay_name || "Barangay"],
      ["Generated (Asia/Manila)", reportTimestamp.format(generatedAt)],
      ["Filed From", appliedFilters.dateFrom || "Any date"],
      ["Filed To", appliedFilters.dateTo || "Any date"],
      ["Case Type", appliedFilters.type],
      ["Status Filter", appliedFilters.status],
      ["Search by Title or Reference", appliedFilters.search || "Any case"],
      ["Filed By", appliedFilters.filedByLabel || "Any staff member"],
      [], ["Metric", "Value"],
      ["Total Cases", summary.total], ["Non-Closed Cases", summary.active],
      ["Closed Cases", summary.closed], ["Case Closure Rate", `${closureRate}%`],
      ...SECRETARY_REPORT_BREAKDOWNS.flatMap(([title, key]) => [[], [title, "Cases"], ...Object.entries(summary[key] || {})]),
    ] : [
      ...(isAdmin ? [
        ["Generated (Asia/Manila)", manilaDate.format(generatedAt)],
        ["Filed From", appliedFilters.dateFrom || "Any date"],
        ["Filed To", appliedFilters.dateTo || "Any date"],
        ["Case Type", appliedFilters.type],
        ["Status Filter", appliedFilters.status],
        ["Case Reference", appliedFilters.search || "Any reference"],
        ["Filed By", appliedFilters.filedByLabel || "Any staff member"],
        [],
      ] : []),
      ["Metric", "Value"],
      ["Total Cases", summary.total],
      ["Active", summary.active],
      ["Closed", summary.closed],
      [isSecretary || isAdmin ? "Case Closure Rate" : "Resolution Rate", `${closureRate}%`],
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
      ...(includeProponents ? [[], [isSecretary ? "By Complainant" : "By Proponent"], ...Object.entries(summary.byProponent)] : []),
      [],
      ["By Lupon Member"],
      ...Object.entries(summary.byLupon || {}),
      ...(isAdmin ? [[], ["Cases Filed per Month (Asia/Manila)"], ...Object.entries(summary.byMonth || {})] : []),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `case-report-${(isSecretary ? manilaDate.format(generatedAt) : new Date().toISOString().slice(0, 10))}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (isSecretary || isAdmin) {
    return (
      <ReportOverview
        secretary={isSecretary}
        filters={filters}
        setFilters={setFilters}
        appliedFilters={appliedFilters}
        staffRoles={STAFF_ROLES}
        summary={summary}
        barangay={barangay}
        closureRate={closureRate}
        admin={isAdmin}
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

  return (
    <div>
      <div className="hidden print:block mb-6 text-center">
        <p className="text-xs tracking-wide uppercase">Republic of the Philippines</p>
        <p className="font-display text-lg font-semibold mt-1">{barangay.barangay_name || "Barangay"}</p>
        {barangay.barangay_address && <p className="text-xs mt-0.5">{barangay.barangay_address}</p>}
        <h1 className="font-display text-xl font-semibold mt-4 uppercase">Case Report</h1>
        <p className="text-sm mt-1">
          {filters.dateFrom || filters.dateTo
            ? `${filters.dateFrom || "…"} to ${filters.dateTo || "…"}`
            : "All dates"}{" "}
          &middot; Generated {new Date().toLocaleDateString("en-PH", { year: "numeric", month: "long", day: "numeric" })}
        </p>
      </div>

      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="font-display text-2xl font-semibold">Reports</h1>
          <p className="text-sm text-foreground-muted mt-1">Case volume and outcomes across the barangay.</p>
        </div>
        <button
          onClick={() => window.print()}
          disabled={!summary}
          className="border border-border rounded-sm hover:bg-muted transition-colors min-h-11 px-4 py-2 font-medium disabled:opacity-60"
        >
          Print
        </button>
      </div>

      <div className="bg-white/90 rounded-sm border border-border p-4 mb-6 flex flex-wrap items-end gap-3 print:hidden">
        <label className="flex flex-col gap-1 min-w-[200px] flex-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">{isAdmin ? "Case reference" : "Search (Barangay / Title)"}</span>
          <input
            type="text"
            placeholder={isAdmin ? "Search by case reference" : "Search by Barangay/Purok or Title..."}
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary text-sm"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Case Type</span>
          <select
            value={filters.type}
            onChange={(e) => setFilters({ ...filters, type: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary text-sm"
          >
            <option value="All">All Types</option>
            <option value="Lupon">Lupon Cases</option>
            <option value="Non-Lupon">Non-Lupon Cases</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Status Filter</span>
          <select
            value={filters.status}
            onChange={(e) => setFilters({ ...filters, status: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary text-sm"
          >
            <option value="All">All Statuses</option>
            <option value="New">New</option>
            <option value="Active">Active</option>
            <option value="Under Mediation">Under Mediation</option>
            <option value="Under Conciliation">Under Conciliation</option>
            <option value="Settled">Settled</option>
            <option value="Closed">Closed</option>
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Filed from</span>
          <input
            type="date"
            value={filters.dateFrom}
            onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Filed to</span>
          <input
            type="date"
            value={filters.dateTo}
            onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Filed by</span>
          <UserPicker
            roles={STAFF_ROLES}
            value={filters.filedBy}
            onChange={(v) => setFilters({ ...filters, filedBy: v })}
            placeholder="Any staff member"
          />
        </label>
        <button
          onClick={() => load()}
          className="bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 px-4 py-2 font-medium"
        >
          Apply
        </button>
        <button
          onClick={exportCsv}
          disabled={!summary}
          className="border border-border rounded-sm hover:bg-muted transition-colors min-h-11 px-4 py-2 font-medium disabled:opacity-60"
        >
          Export CSV
        </button>
      </div>

      {loading && <p className="text-foreground-muted">Loading…</p>}
      {error && <p className="text-danger">{error}</p>}

      {summary && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <StatCard label="Total Cases" value={summary.total} icon="clipboard-list" color="primary" />
            <StatCard label="Active" value={summary.active} icon="info" color="warning" />
            <StatCard label="Closed" value={summary.closed} icon="check-circle" color="accent" />
            <StatCard label="Resolution Rate" value={`${closureRate}%`} icon="shield" color="brass" />
          </div>

          {profile?.role === "admin" ? <ReportCharts summary={summary} /> : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By status</h2>
              {Object.keys(summary.byStatus).length === 0 ? (
                <p className="text-foreground-muted text-sm">No data for this range.</p>
              ) : (
                <DonutChart data={summary.byStatus} centerValue={summary.total} centerLabel="Total" size={170} />
              )}
            </div>
            <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By type</h2>
              {byTypeRows.length === 0 ? (
                <p className="text-foreground-muted text-sm">No data for this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={byTypeRows}>
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#786956" }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: "#786956" }} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
                    <Bar dataKey="value" radius={[3, 3, 0, 0]} maxBarSize={64}>
                      {byTypeRows.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By category</h2>
              {Object.keys(summary.byCategory || {}).length === 0 ? (
                <p className="text-foreground-muted text-sm">No data for this range.</p>
              ) : (
                <DonutChart data={summary.byCategory} size={170} />
              )}
            </div>
            <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By priority</h2>
              {Object.keys(summary.byPriority || {}).length === 0 ? (
                <p className="text-foreground-muted text-sm">No data for this range.</p>
              ) : (
                <DonutChart data={summary.byPriority} size={170} />
              )}
            </div>
            <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By Lupon member</h2>
              <p className="text-xs text-foreground-muted mb-3">Cases each Lupon/Pangkat member has been assigned to.</p>
              {byLuponRows.length === 0 ? (
                <p className="text-foreground-muted text-sm">No Pangkat formations for this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={byLuponRows} layout="vertical" margin={{ left: 24 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#786956" }} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: "#786956" }} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
                    <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={24}>
                      {byLuponRows.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            {summary.byProponent && <div className="bg-white/90 rounded-sm border border-border p-4">
              <h2 className="font-display text-lg font-semibold mb-3">By proponent</h2>
              <p className="text-xs text-foreground-muted mb-3">Cases filed by each complainant.</p>
              {byProponentRows.length === 0 ? (
                <p className="text-foreground-muted text-sm">No data for this range.</p>
              ) : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={byProponentRows} layout="vertical" margin={{ left: 24 }}>
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: "#786956" }} />
                    <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12, fill: "#786956" }} />
                    <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
                    <Bar dataKey="value" radius={[0, 3, 3, 0]} maxBarSize={24}>
                      {byProponentRows.map((_, i) => (
                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>}
          </div>
          )}
        </>
      )}
    </div>
  );
}
