import Link from "next/link";
import Icon from "./Icon";

const COLOR_MAP = {
  primary: { bg: "bg-[#e3eaf7]", text: "text-[#0038a8]" },
  warning: { bg: "bg-[#f3e9d2]", text: "text-[#9c6b1f]" },
  accent: { bg: "bg-[#e2ece4]", text: "text-[#3f6b4b]" },
  danger: { bg: "bg-[#f7dedf]", text: "text-[#c8102e]" },
  brass: { bg: "bg-[#f5eacb]", text: "text-[#9c7d1e]" },
};

export default function StatCard({ label, value, icon, href, color = "primary", subtitle, admin = false }) {
  const c = COLOR_MAP[color] || COLOR_MAP.primary;

  if (admin) {
    return (
      <div className="admin-panel flex h-full flex-col p-4">
        <div className="flex flex-1 items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground-muted">{label}</p>
            <p className="mt-1 font-display text-3xl font-semibold tabular-nums">{value.toLocaleString("en-PH")}</p>
          </div>
          <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${c.bg}`}>
            <Icon name={icon} className={`size-5 ${c.text}`} />
          </span>
        </div>
        {href && <Link href={href} aria-label={`View details for ${label}`} className="admin-button admin-button-secondary mt-3 max-w-full self-start">
          View Details <Icon name="arrow-right" />
        </Link>}
      </div>
    );
  }

  return (
    <div className="bg-white/90 rounded-sm border border-border p-5">
      <div className="flex items-center gap-3 mb-3">
        <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${c.bg}`}>
          <Icon name={icon} className={`w-5 h-5 ${c.text}`} />
        </div>
        <span className="text-xs tracking-wide uppercase text-foreground-muted">{label}</span>
      </div>
      <p className="font-display text-3xl font-semibold">{value}</p>
      {subtitle && <p className="text-sm text-foreground-muted mt-1">{subtitle}</p>}
      {href && (
        <Link href={href} className="text-sm text-primary font-medium hover:underline">
          View details
        </Link>
      )}
    </div>
  );
}
