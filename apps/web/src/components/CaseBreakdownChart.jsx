"use client";

import { PieChart, Pie, Cell, LabelList, ResponsiveContainer, Tooltip } from "recharts";
import { tooltipStyle } from "@/lib/chartTheme";

const DEFAULT_COLORS = ["#0038a8", "#c9a227", "#3f6b4b", "#c8102e", "#786956", "#9c6b1f"];
const percent = new Intl.NumberFormat("en-PH", { style: "percent", maximumFractionDigits: 1 });

export function DeltaBadge({ value, label = "pp", trend = "up" }) {
  const isUp = trend === "up" || value > 0;
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
        isUp ? "bg-accent/15 text-accent" : "bg-danger/15 text-danger"
      }`}
    >
      <span>{isUp ? "↗" : "↘"}</span>
      <span>
        {value > 0 ? `+${value}` : value}
        {label}
      </span>
    </span>
  );
}

export default function CaseBreakdownChart({
  title = "Case Distribution",
  subtitle = "Breakdown of cases by status in the last 30 days",
  data = {},
  deltaValue = 2.4,
  deltaLabel = "%",
  colors = DEFAULT_COLORS,
  centerTotal,
  activeCount,
  layout,
  showPercentages = false,
}) {
  const rows = Object.entries(data).map(([channel, share], idx) => ({
    name: channel,
    share: Number(share) || 0,
    fill: colors[idx % colors.length],
  }));

  const total = rows.reduce((sum, r) => sum + r.share, 0);
  const showCenter = centerTotal != null;

  return (
    <div className={showCenter ? "admin-panel p-4 sm:p-5" : "bg-white/90 rounded-sm border border-border p-5 flex flex-col justify-between shadow-xs"}>
      {/* Header with Title & Delta Badge */}
      <div className="flex items-start justify-between flex-wrap gap-2 mb-3">
        <div>
          <div className={`flex items-center gap-2 ${activeCount != null ? "flex-wrap" : ""}`}>
            <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
            {activeCount != null ? (
              <span className="inline-flex rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-accent">
                {activeCount.toLocaleString("en-PH")} Active {activeCount === 1 ? "Case" : "Cases"}
              </span>
            ) : deltaValue != null && <DeltaBadge value={deltaValue} label={deltaLabel} />}
          </div>
          {subtitle && <p className={`${showCenter ? "text-sm" : "text-xs"} text-foreground-muted mt-0.5`}>{subtitle}</p>}
        </div>
      </div>

      {/* Chart Content */}
      {!showCenter && total === 0 ? (
        <p className="text-foreground-muted text-sm py-10 text-center">No case data recorded yet.</p>
      ) : (
        <div className={layout?.body || "flex flex-col items-center"}>
          <div className={layout?.plot || `w-full relative ${showCenter ? "h-60" : "h-56"}`}>
            {total > 0 ? <ResponsiveContainer width="100%" height="100%">
              <PieChart margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
                <Pie
                  data={rows}
                  dataKey="share"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={layout?.plot ? "61%" : showCenter ? 69 : 36}
                  outerRadius={layout?.plot ? "96%" : showCenter ? 106 : 84}
                  paddingAngle={3}
                  isAnimationActive={showCenter ? false : undefined}
                  stroke="#ffffff"
                  strokeWidth={2}
                >
                  {!showCenter && <LabelList
                    dataKey="share"
                    position="inside"
                    fill="#ffffff"
                    fontSize={12}
                    fontWeight={700}
                    formatter={(val) => {
                      const pct = total > 0 ? Math.round((Number(val) / total) * 100) : 0;
                      return pct > 5 ? `${pct}%` : "";
                    }}
                  />}
                  {rows.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip {...tooltipStyle} />
              </PieChart>
            </ResponsiveContainer> : (
              <div className={layout?.emptyRing || "absolute inset-0 m-auto size-[212px] max-w-full rounded-full border-[37px] border-muted"} aria-hidden="true" />
            )}
            {showCenter && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-3xl font-semibold tabular-nums">{centerTotal.toLocaleString("en-PH")}</span>
                <span className="text-sm text-foreground-muted">Total cases</span>
              </div>
            )}
          </div>

          {/* Custom Accessible Legend for Senior Lupon & Staff */}
          {showCenter && total === 0 ? (
            <p className="text-sm text-foreground-muted">No case data recorded yet.</p>
          ) : <div className={layout?.legend || `w-full grid gap-2 mt-3 pt-3 border-t border-border ${showCenter ? "grid-cols-1 min-[380px]:grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}>
            {rows.map((r) => (
              <div key={r.name} className={`flex items-center gap-2 ${layout?.legendItem || (showCenter ? "text-sm rounded-md bg-muted/60 px-2.5 py-1.5" : "text-xs")}`}>
                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: r.fill }} aria-hidden="true" />
                <span className={`text-foreground font-medium ${showCenter ? "min-w-0 wrap-break-word" : "truncate"}`}>{r.name}{showCenter ? "" : ":"}</span>
                <span className={`font-bold text-foreground ${showCenter ? "ml-auto tabular-nums" : ""} ${showPercentages ? "shrink-0" : ""}`}>
                  {r.share}{showPercentages && ` (${percent.format(r.share / total)})`}
                </span>
              </div>
            ))}
          </div>}
        </div>
      )}
    </div>
  );
}
