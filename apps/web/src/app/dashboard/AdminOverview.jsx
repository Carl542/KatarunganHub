"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import { ROLES } from "@/lib/roles";
import { CHART_COLORS } from "@/components/DonutChart";
import StatCard from "@/components/StatCard";
import Icon from "@/components/Icon";

import CaseBreakdownChart from "@/components/CaseBreakdownChart";

const SHORT_ROLE_LABELS = {
  admin: "Admin",
  punong: "Punong Brgy",
  secretary: "Secretary",
  lupon: "Lupon Member",
  complainant: "Complainant",
  respondent: "Respondent",
};

const timestamp = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

function EmptyState({ icon, title, description }) {
  return (
    <div className="grid justify-items-center px-4 py-8 text-center">
      <span className="mb-3 grid size-11 place-items-center rounded-lg bg-muted text-primary">
        <Icon name={icon} className="size-5" />
      </span>
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm text-foreground-muted">{description}</p>
    </div>
  );
}

function PanelHeading({ title, href, linkLabel }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 sm:px-5">
      <h2 className="font-display text-lg font-semibold">{title}</h2>
      <Link href={href} className="admin-button admin-button-secondary">
        {linkLabel} <Icon name="arrow-right" />
      </Link>
    </div>
  );
}

function RoleBarCard({ title, data }) {
  const rows = Object.entries(data).map(([name, value]) => ({ name, value }));
  const maximum = Math.max(1, ...rows.map(({ value }) => value));

  return (
    <section className="admin-panel p-4 sm:p-5">
      <div>
        <h2 className="font-display text-lg font-semibold text-foreground">{title}</h2>
        <p className="mt-0.5 text-sm text-foreground-muted">User account distribution across system roles</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-foreground-muted text-sm py-10 text-center">No data yet.</p>
      ) : (
        <ul className="mt-5 grid gap-4">
          {rows.map(({ name, value }, index) => (
            <li key={name} className="grid grid-cols-[minmax(5.5rem,7.25rem)_minmax(0,1fr)] items-center gap-2 text-sm sm:gap-3">
              <span className="font-medium">{name}</span>
              <div className="admin-role-track relative mr-[4ch]">
                <div className="admin-role-fill relative" style={{ width: `${value / maximum * 100}%`, backgroundColor: CHART_COLORS[index % CHART_COLORS.length] }}>
                  <span className="absolute left-full top-1/2 ml-1.5 -translate-y-1/2 font-semibold tabular-nums">{value}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AdminOverview() {
  const [stats, setStats] = useState(null);
  const [activity, setActivity] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchOverview = () => {
    setLoading(true);
    setError("");
    Promise.all([
      apiFetch("/users"),
      apiFetch("/audit-logs"),
      apiFetch("/reports/summary"),
      apiFetch("/notifications"),
    ])
      .then(([users, auditLogs, caseSummary, deliveryHistory]) => {
        const byRole = {};
        for (const u of users) byRole[u.role] = (byRole[u.role] || 0) + 1;

        setStats({
          totalUsers: users.length,
          activeUsers: users.filter((u) => u.status === "Active").length,
          totalCases: caseSummary.total,
          activeCases: caseSummary.active,
          byRole,
          byStatus: caseSummary.byStatus,
        });
        setActivity(auditLogs.slice(0, 5));
        setNotifications(deliveryHistory.slice(0, 5));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchOverview();
  }, []);

  if (loading) return (
    <div role="status" className="admin-panel flex items-center gap-2 p-4 text-foreground-muted">
      <Icon name="refresh-cw" className="size-4 motion-safe:animate-spin" />
      Loading overview…
    </div>
  );
  if (error)
    return (
      <div role="alert" className="admin-panel flex max-w-xl flex-col gap-3 border-rose-200! bg-rose-50! p-5">
        <div className="flex items-center gap-2 text-rose-800 font-semibold text-base">
          <Icon name="alert-circle" className="w-5 h-5 shrink-0 text-rose-600" />
          <span>Server Connection Issue</span>
        </div>
        <p className="text-sm text-rose-700">
          {error.includes("Failed to fetch")
            ? "Could not reach the backend server API. If the server was sleeping (Render free tier), it may take 20-30 seconds to wake up."
            : error}
        </p>
        <button
          onClick={fetchOverview}
          type="button"
          className="admin-button admin-button-danger self-start"
        >
          <Icon name="refresh-cw" className="w-4 h-4" />
          Retry Connection
        </button>
      </div>
    );

  return <AdminOverviewContent stats={stats} activity={activity} notifications={notifications} />;
}

function AdminOverviewContent({ stats, activity, notifications }) {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-1 items-stretch gap-3 min-[360px]:grid-cols-2 xl:grid-cols-4">
        <StatCard admin label="Total Users" value={stats.totalUsers} href="/dashboard/users" icon="users" color="primary" />
        <StatCard admin label="Active Accounts" value={stats.activeUsers} href="/dashboard/users" icon="user-check" color="accent" />
        <StatCard admin label="Total Cases" value={stats.totalCases} href="/dashboard/reports" icon="clipboard-list" color="brass" />
        <StatCard admin label="Active Cases" value={stats.activeCases} href="/dashboard/reports" icon="file-text" color="warning" />
      </div>

      <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2">
        <CaseBreakdownChart
          title="Cases by Status"
          subtitle="Breakdown of barangay cases by current status"
          data={stats.byStatus}
          centerTotal={stats.totalCases}
          deltaValue={stats.activeCases}
          deltaLabel=" Active"
        />
        <RoleBarCard title="Users by Role" data={Object.fromEntries(Object.entries(stats.byRole).map(([r, n]) => [SHORT_ROLE_LABELS[r] || ROLES[r] || r, n]))} />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <section className="admin-panel">
          <PanelHeading title="Notification Delivery" href="/dashboard/notifications" linkLabel="View notifications" />

          {notifications.length === 0 && <EmptyState icon="bell" title="No notifications yet" description="Recent delivery activity will appear here." />}

          {notifications.length > 0 && (
            <ul>
              {notifications.map((notification) => (
                <li key={notification.id} className="border-t border-border first:border-t-0">
                  <Link
                    href="/dashboard/notifications"
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary sm:px-5"
                  >
                    <span className="w-8 h-8 rounded-sm bg-[#e3eaf7] text-[#0038a8] flex items-center justify-center shrink-0">
                      <Icon name="bell" className="w-4 h-4" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block">{notification.channel} &middot; {notification.status}</span>
                      {notification.complaint?.reference_number && (
                        <span className="ref-number text-foreground-muted text-xs block">
                          {notification.complaint.reference_number}
                        </span>
                      )}
                    </span>
                    <time dateTime={notification.created_at} className="text-xs tabular-nums text-foreground-muted">{timestamp.format(new Date(notification.created_at))}</time>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="admin-panel">
          <PanelHeading title="Recent Activity" href="/dashboard/audit-logs" linkLabel="View all" />

          {activity.length === 0 && <EmptyState icon="clipboard-list" title="No recent activity" description="Recent audit log entries will appear here." />}

          {activity.length > 0 && (
            <ul>
              {activity.map((entry) => (
                <li key={entry.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-sm first:border-t-0 sm:px-5 xl:grid-cols-[auto_minmax(0,1fr)_auto]">
                  <span className="row-span-2 grid size-8 place-items-center rounded-lg bg-muted text-primary xl:row-span-1">
                    <Icon name="clipboard-list" className="size-4" />
                  </span>
                  <span className="wrap-break-word font-medium">{entry.action}</span>
                  <time dateTime={entry.created_at} className="col-start-2 text-xs tabular-nums text-foreground-muted xl:col-start-auto">
                    {timestamp.format(new Date(entry.created_at))}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
