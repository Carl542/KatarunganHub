import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CHART_COLORS } from "@/components/DonutChart";
import Icon from "@/components/Icon";
import UserPicker from "@/components/UserPicker";
import { apiFetch } from "@/lib/apiClient";
import { barCursorFill, tooltipStyle } from "@/lib/chartTheme";
import styles from "./ReportOverview.module.css";
import printStyles from "./SecretaryReportPrint.module.css";
import { SECRETARY_REPORT_BREAKDOWNS } from "./secretaryReport";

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
const ADMIN_STATUS_COLORS = {
  New: "#0038a8",
  Active: "#087d8c",
  Pending: "#c9a227",
  "Under Mediation": "#7250a2",
  "Under Conciliation": "#5277ad",
  Settled: "#397d60",
  Closed: "#23532d",
  "Settlement monitoring": "#887056",
  "Proper disposition": "#aa571f",
};
const PRIORITY_COLORS = { Unset: "#717780", Low: "#3f6b4b", Medium: "#c9a227", High: "#c8102e" };
const CATEGORY_COLORS = [...CHART_COLORS, "#54749b", "#795d8b", "#277d80", "#986588", "#5b732f", "#b45e32"];
const PRIMARY_BLUE = "#0038a8";
const COMPLAINANT_GOLD = "#b18a25";
const SECRETARY_BAR_COLORS = {
  byCategory: "#0038A8",
  byLupon: "#0D2554",
  byProponent: "#B58B28",
};
const AXIS_LINE = { stroke: "#94a3b8" };
const CATEGORY_TICK = { fontSize: 13, fill: "#334155" };
const AXIS_TICK = { fontSize: 13, fill: "#64748b" };
const TYPES = [["All", "All Types"], ["Lupon", "Lupon Cases"], ["Non-Lupon", "Non-Lupon Cases"]];
const STATUSES = [["All", "All Statuses"], ...["New", "Active", "Under Mediation", "Under Conciliation", "Settled", "Closed"].map((value) => [value, value])];
const ADMIN_STATUSES = [...STATUSES, ...["Settlement monitoring", "Proper disposition"].map((value) => [value, value])];
const numberFormat = new Intl.NumberFormat("en-PH");
const monthFormat = new Intl.DateTimeFormat("en-PH", { month: "short", year: "numeric", timeZone: "UTC" });

function integerAxis(values) {
  const highest = values.reduce((max, value) => Math.max(max, value), 1);
  const target = Math.max(1, highest / 4);
  const scale = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 5, 10].map((factor) => factor * scale).find((size) => size >= target);
  const intervals = Math.ceil(highest / step);
  return { max: intervals * step, ticks: Array.from({ length: intervals + 1 }, (_, index) => index * step) };
}

function ReportIcon({ name }) {
  const paths = {
    filter: "M3 4h18l-7 8v6l-4 2v-8z",
    download: "M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5",
    printer: "M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7zM16 11h1",
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="size-5 shrink-0"><path d={paths[name]} /></svg>;
}

function FilterField({ label, children, icon, className = "" }) {
  return (
    <label className={`${styles.field} ${className}`}>
      <span>{label}</span>
      <span className={`relative block min-w-0 ${icon ? styles.withIcon : ""}`}>
        {icon && <Icon name={icon} className={styles.fieldIcon} />}
        {children}
      </span>
    </label>
  );
}

function SelectField({ label, value, options, onChange }) {
  return (
    <FilterField label={label}>
      <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
      <Icon name="chevron-right" className={styles.selectIcon} />
    </FilterField>
  );
}

function FilingStaff({ staffRoles, filters, setFilters }) {
  const [staff, setStaff] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let ignore = false;
    apiFetch("/users/lookup").then((users) => {
      if (!ignore) setStaff(users.filter((user) => staffRoles.includes(user.role)));
    }).catch(() => { if (!ignore) setFailed(true); });
    return () => { ignore = true; };
  }, [staffRoles, attempt]);
  return (
    <div className="min-w-0">
      <FilterField label="Filed By">
        <select aria-label="Filed By" value={filters.filedBy} disabled={!staff} onChange={(event) => {
          const person = staff.find((user) => user.id === event.target.value);
          setFilters((previous) => ({ ...previous, filedBy: person?.id || "", filedByLabel: person?.full_name || "" }));
        }}>
          <option value="">{failed ? "Staff list unavailable" : staff ? "Any staff member" : "Loading staff…"}</option>
          {staff?.map(({ id, full_name, role }) => <option key={id} value={id}>{full_name} ({role})</option>)}
        </select>
        <Icon name="chevron-right" className={styles.selectIcon} />
      </FilterField>
      {failed && <button type="button" className="text-xs text-primary underline" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Retry staff lookup</button>}
    </div>
  );
}

function ReportFilters({ filters, setFilters, staffRoles, loading, onApply, onReset, secretary, admin }) {
  const update = (key) => (value) => setFilters((previous) => ({ ...previous, [key]: value }));
  return (
    <section className={`admin-panel ${styles.card} ${styles.filters} print:hidden`} aria-labelledby="report-filters-title">
      <h2 id="report-filters-title" className="flex items-center gap-2 font-display text-lg font-semibold">
        <ReportIcon name="filter" /> Report Filters
      </h2>
      <form className={styles.filterGrid} onSubmit={(event) => { event.preventDefault(); if (!loading) onApply(); }}>
        <FilterField label={admin ? "Case Reference" : secretary ? "Search by Title or Reference" : "Search (Barangay / Title)"} icon="search" className={styles.searchField}>
          <input type="search" placeholder={admin ? "Search by case reference" : secretary ? "Search cases…" : "Search by barangay or title…"} value={filters.search} onChange={(event) => update("search")(event.target.value)} />
        </FilterField>
        <SelectField label="Case Type" value={filters.type} options={secretary ? [...TYPES, ["Pending classification", "Pending classification"]] : TYPES} onChange={update("type")} />
        <SelectField label="Status Filter" value={filters.status} options={admin || secretary ? ADMIN_STATUSES : STATUSES} onChange={update("status")} />
        <FilterField label="Filed From"><input type="date" value={filters.dateFrom} onChange={(event) => update("dateFrom")(event.target.value)} /></FilterField>
        <FilterField label="Filed To"><input type="date" value={filters.dateTo} onChange={(event) => update("dateTo")(event.target.value)} /></FilterField>
        {admin || secretary ? <FilingStaff {...{ staffRoles, filters, setFilters }} /> : <FilterField label="Filed By">
          <UserPicker roles={staffRoles} value={filters.filedBy} onChange={update("filedBy")} placeholder="Any staff member" />
          <Icon name="chevron-right" className={styles.selectIcon} />
        </FilterField>}
        <div className={styles.filterActions}>
          <button type="button" disabled={loading} onClick={onReset} className={`admin-button admin-button-secondary ${styles.action} ${styles.reset}`}><Icon name="refresh-cw" /> Reset Filters</button>
          <button type="submit" disabled={loading} aria-busy={loading} className={`admin-button admin-button-primary ${styles.action} ${styles.apply}`}>
            {loading ? <Icon name="refresh-cw" className="motion-safe:animate-spin" /> : <ReportIcon name="filter" />}
            {loading ? "Applying…" : "Apply Filters"}
          </button>
        </div>
      </form>
    </section>
  );
}

function SummaryCards({ summary, closureRate, admin, secretary }) {
  const metrics = [
    { label: "Total Cases", value: numberFormat.format(summary.total), icon: "clipboard-list", color: styles.blue },
    { label: secretary ? "Non-Closed Cases" : "Active Cases", value: numberFormat.format(summary.active), icon: "info", color: styles.gold,
      note: secretary ? "All cases without Closed status." : admin ? "All open cases. The Active status counts only cases at that workflow status." : undefined },
    { label: "Closed Cases", value: numberFormat.format(summary.closed), icon: "check-circle", color: styles.green },
    { label: "Case Closure Rate", value: `${closureRate}%`, icon: "shield", color: styles.gold, note: "Closed cases ÷ total cases" },
  ];
  return (
    <dl className={`${styles.metricGrid} ${secretary ? printStyles.screenSummary : ""}`}>
      {metrics.map(({ label, value, icon, color, note }) => (
        <div key={label} className={`admin-panel ${styles.card} ${styles.metric}`}>
          <span className={`grid size-11 shrink-0 place-items-center rounded-lg ${color}`}><Icon name={icon} className="size-5" /></span>
          <div>
            <dt className="text-sm font-medium text-foreground-muted">{label}</dt>
            <dd className="font-display text-2xl font-bold tabular-nums sm:text-3xl">{value}</dd>
            {note && <dd className="text-xs text-foreground-muted">{note}</dd>}
          </div>
        </div>
      ))}
    </dl>
  );
}

function ChartCard({ title, description, children }) {
  return <section className={`admin-panel ${styles.card} ${styles.chart}`}><h2 className="font-display text-lg font-semibold">{title}</h2>{description && <p className="mt-1 text-xs text-foreground-muted">{description}</p>}{children}</section>;
}

function chartRows(data, colorFor) {
  return Object.entries(data || {}).map(([name, value], index) => ({ name, value, color: colorFor(name, index) }));
}

function DonutBreakdown({ title, data, center, colors = {}, palette = CHART_COLORS, admin = false }) {
  const rows = chartRows(data, (name, index) => colors[name] || palette[index % palette.length]);
  const hasData = rows.some(({ value }) => value > 0);
  return (
    <ChartCard title={title}>
      <div className={styles.donutLayout}>
        <div className={styles.donut}>
          {hasData ? (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart accessibilityLayer>
                <Pie data={rows} dataKey="value" nameKey="name" innerRadius={admin ? "73%" : "63%"} outerRadius="96%" strokeWidth={0} isAnimationActive={false}>
                  {rows.map(({ name, color }) => <Cell key={name} fill={color} />)}
                </Pie>
                <Tooltip {...tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
          ) : <div className={styles.emptyRing} aria-hidden="true" />}
          <div className={styles.donutCenter}>
            <strong className="font-display text-lg tabular-nums">{numberFormat.format(center)}</strong>
            <span className="text-xs text-foreground-muted">Total cases</span>
          </div>
        </div>
        {rows.length === 0 ? <p className={styles.empty}>No data for this range.</p> : (
          <ul className={styles.legend}>
            {rows.map(({ name, value, color }) => (
              <li key={name}>
                <span className={styles.swatch} style={{ background: color }} aria-hidden="true" />
                <span className="wrap-break-word">{name}</span>
                <strong className="tabular-nums">{numberFormat.format(value)}</strong>
              </li>
            ))}
          </ul>
        )}
      </div>
    </ChartCard>
  );
}

function SecretaryTypeTick({ x, y, payload }) {
  const words = payload.value === "Pending classification" ? ["Pending", "classification"] : [payload.value];
  return <text x={x} y={y + 12} textAnchor="middle" fill={CATEGORY_TICK.fill} fontSize={11}>
    {words.map((word, index) => <tspan key={word} x={x} dy={index === 0 ? 0 : 12}>{word}</tspan>)}
  </text>;
}

function CasesByType({ data, secretary }) {
  const rows = chartRows(data, (name) => name === "Non-Lupon" ? "#c9a227" : secretary && name === "Pending classification" ? "#717780" : PRIMARY_BLUE);
  const axis = integerAxis(rows.map(({ value }) => value));
  return (
    <ChartCard title="Cases by Type">
      {rows.length === 0 ? <p className={styles.empty}>No data for this range.</p> : (
        <div className={styles.typeChart}>
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart accessibilityLayer data={rows} margin={{ top: 22, right: 6, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 3" />
              <XAxis dataKey="name" tick={secretary ? <SecretaryTypeTick /> : CATEGORY_TICK} height={secretary ? 36 : undefined} interval={secretary ? 0 : undefined} tickLine={false} axisLine={AXIS_LINE} />
              <YAxis allowDecimals={false} width={Math.max(34, numberFormat.format(axis.max).length * 8 + 10)}
                tickFormatter={numberFormat.format} tick={AXIS_TICK} tickLine={false} axisLine={AXIS_LINE}
                domain={[0, axis.max]} ticks={axis.ticks} interval={0} />
              <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
              <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={64} isAnimationActive={false}>
                {rows.map(({ name, color }) => <Cell key={name} fill={color} />)}
                <LabelList dataKey="value" position="top" formatter={numberFormat.format} fill="#0f172a" fontSize={14} fontWeight={700} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <p className="sr-only">{rows.map(({ name, value }) => `${name}: ${value}`).join(", ")}</p>
        </div>
      )}
    </ChartCard>
  );
}

function MonthTick({ x, y, payload }) {
  const [month, year] = payload.value.split(" ");
  return (
    <text x={x} y={y + 11} textAnchor="middle" fill={CATEGORY_TICK.fill} fontSize={11}>
      <tspan x={x}>{month}</tspan>
      <tspan x={x} dy="1.2em">{year}</tspan>
    </text>
  );
}

function CasesByMonth({ data }) {
  const rows = Object.entries(data || {}).map(([month, value]) => ({
    month, name: monthFormat.format(new Date(`${month}-01T00:00:00Z`)), value,
  }));
  const axis = integerAxis(rows.map(({ value }) => value));
  const groups = [];
  for (let index = 0; index < rows.length; index += 6) groups.push(rows.slice(index, index + 6));
  return (
    <ChartCard title="Cases Filed per Month" description="Filing dates in Asia/Manila.">
      {rows.length === 0 ? <p className={styles.empty}>No filing dates for this range.</p> : (
        <div className={styles.monthlyPlots}>
          {groups.map((group) => <div className={styles.typeChart} key={group[0].month}>
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <BarChart accessibilityLayer data={group} margin={{ top: 22, right: 8, left: 0, bottom: 2 }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" strokeDasharray="4 3" />
                <XAxis dataKey="name" tick={<MonthTick />} interval={0} height={36} tickLine={false} axisLine={AXIS_LINE} />
                <YAxis allowDecimals={false} width={Math.max(34, numberFormat.format(axis.max).length * 8 + 10)}
                  tickFormatter={numberFormat.format} tick={AXIS_TICK} tickLine={false} axisLine={AXIS_LINE}
                  domain={[0, axis.max]} ticks={axis.ticks} interval={0} />
                <Tooltip {...tooltipStyle} cursor={{ fill: barCursorFill }} />
                <Bar dataKey="value" name="Cases filed" fill={PRIMARY_BLUE} radius={[4, 4, 0, 0]} maxBarSize={48} minPointSize={1} isAnimationActive={false}>
                  {group.map(({ month, value }) => <Cell key={month} fill={value === 0 ? "transparent" : PRIMARY_BLUE} />)}
                  <LabelList dataKey="value" position="top" formatter={numberFormat.format} fill="#0f172a" fontSize={12} fontWeight={700} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>)}
          <p className="sr-only">{rows.map(({ name, value }) => `${name}: ${value}`).join(", ")}</p>
        </div>
      )}
    </ChartCard>
  );
}

function HorizontalBreakdown({ title, description, data, empty, palette, colors, barColor }) {
  const [dismissedHint, setDismissedHint] = useState(null);
  const rows = chartRows(data, (name, index) => colors?.[name] ?? palette?.[index % palette.length] ?? barColor)
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name, "en-PH"));
  const axis = integerAxis(rows.map(({ value }) => value));
  const max = axis.max;
  const countWidth = numberFormat.format(max).length;
  return (
    <ChartCard title={title} description={description}>
      {rows.length === 0 ? <p className={styles.empty}>{empty}</p> : (
        <div className={styles.horizontalPlot} style={{ "--count-width": countWidth }}>
        <ul className={barColor ? `${styles.horizontalBars} ${styles.comparisonBars}` : styles.horizontalBars}>
          {rows.map(({ name, value, color }) => (
            <li
              key={name}
              tabIndex={0}
              data-hint-dismissed={dismissedHint === name}
              onFocus={() => setDismissedHint(null)}
              onPointerEnter={() => setDismissedHint(null)}
              onKeyDown={(event) => { if (event.key === "Escape") setDismissedHint(name); }}
            >
              <span className="wrap-break-word">{name}</span>
              {barColor && <strong className={styles.comparisonCount}>{numberFormat.format(value)}</strong>}
              <span className={styles.barSpace}>
                <svg className={styles.barGrid} viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
                  {axis.ticks.slice(1).map((tick) => (
                    <line key={tick} x1={tick / max * 100} x2={tick / max * 100} y1="0" y2="30" vectorEffect="non-scaling-stroke" />
                  ))}
                </svg>
                <span aria-hidden="true" className={styles.bar} style={{ width: `${value / max * 100}%`, backgroundColor: color }} />
                {!barColor && <strong className="tabular-nums">{numberFormat.format(value)}</strong>}
              </span>
              <span className={styles.barHint} aria-hidden="true">{name}: {numberFormat.format(value)} {value === 1 ? "case" : "cases"}</span>
            </li>
          ))}
        </ul>
        <div className={barColor ? `${styles.horizontalAxis} ${styles.comparisonAxis}` : styles.horizontalAxis} aria-hidden="true"><span>{axis.ticks.map((tick) => (
          <span key={tick} style={{ insetInlineStart: `${tick / max * 100}%` }}>{numberFormat.format(tick)}</span>
        ))}</span></div>
        </div>
      )}
    </ChartCard>
  );
}

function PrintHeading({ barangay, appliedFilters, generatedAt, secretary }) {
  const { dateFrom, dateTo, type, status, search, filedBy, filedByLabel } = appliedFilters;
  const details = secretary ? [
    `Reporting period: ${dateFrom || "Any date"} to ${dateTo || "Any date"}`,
    `Case type: ${type === "All" ? "All types" : type}`,
    `Status: ${status === "All" ? "All statuses" : status}`,
    `Search: ${search || "Any case"}`,
    `Filed by: ${filedByLabel || "Any staff member"}`,
  ] : [
    dateFrom || dateTo ? `${dateFrom || "…"} to ${dateTo || "…"}` : "All dates",
    type !== "All" && type,
    status !== "All" && status,
    search && `Search: ${search}`,
    filedBy && (filedByLabel ? `Filed by ${filedByLabel}` : "Filtered by filing staff"),
  ].filter(Boolean);
  return (
    <div className={`${styles.printHeading} ${secretary ? printStyles.officialHeading : ""}`}>
      <p className="text-xs uppercase tracking-wide">Republic of the Philippines</p>
      <p className="font-display text-lg font-semibold">{barangay.barangay_name || "Barangay"}</p>
      {barangay.barangay_address && <p className="text-xs">{barangay.barangay_address}</p>}
      <h1 className="mt-3 font-display text-xl font-semibold">Case Report</h1>
      <p className="text-sm wrap-break-word">{details.join(" · ")}</p>
      <p className="text-xs">Generated {(generatedAt || new Date()).toLocaleString("en-PH", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Manila" })} (Asia/Manila)</p>
    </div>
  );
}

export function ReportCharts({ summary, secretary = false, admin = false }) {
  return (
    <div className={styles.chartRegion} data-admin-report={admin} data-secretary-report={secretary}>
      <div className={styles.analyticsGrid}>
        <DonutBreakdown title="Cases by Status" data={summary.byStatus} center={summary.total} colors={admin || secretary ? ADMIN_STATUS_COLORS : STATUS_COLORS} admin={admin} />
        <CasesByType data={summary.byType} secretary={secretary} />
        {secretary && <DonutBreakdown title="Cases by Priority" data={summary.byPriority} center={summary.total} colors={PRIORITY_COLORS} />}
        {secretary
          ? <HorizontalBreakdown title="Cases by Category" data={summary.byCategory} empty="No data for this range." barColor={SECRETARY_BAR_COLORS.byCategory} />
          : <DonutBreakdown title="Cases by Category" data={summary.byCategory} center={summary.total} palette={CATEGORY_COLORS} admin={admin} />}
        {!secretary && <DonutBreakdown title="Cases by Priority" data={summary.byPriority} center={summary.total} colors={PRIORITY_COLORS} admin={admin} />}
        <HorizontalBreakdown title="Cases by Lupon Member" description={admin ? "Distinct cases per eligible official recorded in Pangkat formations." : secretary ? "Distinct Lupon cases per member recorded in Pangkat formations." : undefined} data={summary.byLupon} empty={admin ? "No eligible Pangkat assignments for this range." : "No Pangkat formations for this range."} barColor={secretary ? SECRETARY_BAR_COLORS.byLupon : PRIMARY_BLUE} />
        {admin ? <CasesByMonth data={summary.byMonth} /> : summary.byProponent && <HorizontalBreakdown title={secretary ? "Cases by Complainant" : "Cases by Proponent"} description={secretary ? "Cases grouped by linked complainant account." : undefined} data={summary.byProponent} empty="No data for this range." barColor={secretary ? SECRETARY_BAR_COLORS.byProponent : COMPLAINANT_GOLD} />}
      </div>
    </div>
  );
}

function SecretaryPrintSummary({ summary, closureRate }) {
  const metrics = [
    ["Total", numberFormat.format(summary.total)],
    ["Non-closed", numberFormat.format(summary.active)],
    ["Closed", numberFormat.format(summary.closed)],
    ["Closure rate", `${closureRate}%`],
  ];
  return <dl className={printStyles.printSummary} aria-label="Report summary">
    {metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}

function SecretaryPrintBreakdowns({ summary }) {
  return <div className={printStyles.breakdowns}>
    {SECRETARY_REPORT_BREAKDOWNS.map(([title, key]) => {
      const rows = Object.entries(summary[key] || {}).sort(([a, left], [b, right]) => right - left || a.localeCompare(b, "en-PH"));
      const max = Math.max(1, ...rows.map(([, count]) => count));
      const sections = Math.max(1, Math.ceil(rows.length / 12));
      return Array.from({ length: sections }, (_, index) => (
        <section className={printStyles.breakdown} key={`${key}-${index}`}>
          <h2>{title}{index > 0 && " (continued)"}</h2>
          {rows.length ? <ul>
            {rows.slice(index * 12, (index + 1) * 12).map(([name, count]) => (
              <li key={name}>
                <span>{name}</span>
                <span aria-hidden="true" className={printStyles.track}>
                  <span style={{ width: `${count / max * 100}%`, backgroundColor: (key === "byStatus" ? ADMIN_STATUS_COLORS[name] : key === "byPriority" ? PRIORITY_COLORS[name] : SECRETARY_BAR_COLORS[key]) || PRIMARY_BLUE }} />
                </span>
                <strong>{numberFormat.format(count)}</strong>
              </li>
            ))}
          </ul> : <p>No data for this range.</p>}
        </section>
      ));
    })}
  </div>;
}

export default function ReportOverview({ filters, setFilters, appliedFilters, staffRoles, summary, barangay, closureRate, error, loading, onApply, onReset, onExport, onRetry, generatedAt, secretary = false, admin = false }) {
  const ready = summary && (!(admin || secretary) || (!loading && !error));
  const filtered = appliedFilters.dateFrom || appliedFilters.dateTo || appliedFilters.filedBy
    || appliedFilters.search || appliedFilters.type !== "All" || appliedFilters.status !== "All";
  return (
    <div className={`${styles.page} ${secretary ? printStyles.secretaryPage : ""}`} data-admin-report={admin} data-secretary-report={secretary}>
      {ready && <PrintHeading barangay={barangay} appliedFilters={appliedFilters} generatedAt={generatedAt} secretary={secretary} />}
      <div className={`${styles.pageHeading} print:hidden`}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Reports</h1>
          <p className="mt-1 text-sm text-foreground-muted">Case volume and outcomes across the barangay.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onExport} disabled={!ready || loading} className={`admin-button admin-button-secondary ${styles.action}`}><ReportIcon name="download" /> Export CSV</button>
          <button type="button" onClick={() => window.print()} disabled={!ready || loading} className={`admin-button admin-button-secondary ${styles.action}`}><ReportIcon name="printer" /> Print</button>
        </div>
      </div>
      <ReportFilters {...{ filters, setFilters, staffRoles, loading, onApply, onReset, secretary, admin }} />
      {loading && <p role="status" className="text-sm text-foreground-muted print:hidden">Loading report…</p>}
      {error && <div className="flex items-center gap-3 print:hidden"><p role="alert" className="text-sm text-danger">{error}</p>
        {(admin || secretary) && onRetry && <button type="button" onClick={onRetry} className={`admin-button admin-button-secondary ${styles.action}`}>Retry</button>}
      </div>}
      {(admin || secretary) && ready && summary.total === 0 && <p role="status" className="text-sm text-foreground-muted">
        {filtered ? "No cases match the applied filters." : "No cases have been filed yet."}
      </p>}
      {ready && (
        <>
          <SummaryCards summary={summary} closureRate={closureRate} admin={admin} secretary={secretary} />
          <ReportCharts summary={summary} secretary={secretary} admin={admin} />
          {secretary && <>
            <SecretaryPrintSummary summary={summary} closureRate={closureRate} />
            <SecretaryPrintBreakdowns summary={summary} />
          </>}
        </>
      )}
    </div>
  );
}
