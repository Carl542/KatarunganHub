"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";
import { canAccessDashboardRoute } from "@/lib/dashboardPermissions";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import { PUNONG_CASES_API, SECRETARY_CASE_FILTERS, punongCaseGroup } from "@/lib/secretaryCaseSummary";
import Icon from "@/components/Icon";
import LuponCaseRecords from "./LuponCaseRecords";
import SecretaryCaseRecords from "./SecretaryCaseRecords";

const STATUS_COLOR = {
  Closed: "text-accent",
  Active: "text-warning",
  "Under Mediation": "text-warning",
  New: "text-primary",
};

export default function CasesPage() {
  const profile = useCurrentProfile();
  if (profile?.role === "lupon") return <LuponCaseRecords />;
  return profile?.role === "secretary" ? <SecretaryCaseRecords /> : <PunongCases profile={profile} />;
}

function PunongCases({ profile }) {
  const initialGroup = useSearchParams().get("group");
  return <StaffCases key={initialGroup} profile={profile} initialGroup={initialGroup} />;
}

function StaffCases({ profile, initialGroup }) {
  const [cases, setCases] = useState([]);
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState(
    typeof initialGroup === "string" && Object.hasOwn(SECRETARY_CASE_FILTERS, initialGroup) ? initialGroup : "all",
  );
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch(PUNONG_CASES_API)
      .then(setCases)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = cases.filter((c) => {
    const q = query.toLowerCase();
    const matchesQuery =
      (c.reference_number || "").toLowerCase().includes(q) ||
      (c.title || "").toLowerCase().includes(q) ||
      (c.status || "").toLowerCase().includes(q);

    const matchesType =
      typeFilter === "all"
        ? true
        : typeFilter === "my_pangkat"
        ? Boolean(c.pangkatPosition)
        : c.type === typeFilter;

    const matchesStatus = statusFilter === "all" || statusFilter === punongCaseGroup(c);

    return matchesQuery && matchesType && matchesStatus;
  });

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">{profile?.role === "lupon" ? "Assigned Cases" : "Cases"}</h1>
          <p className="text-sm text-foreground-muted mt-1">{profile?.role === "lupon" ? "Cases assigned to your account or current Pangkat panel." : "Complaints filed at the barangay and their status."}</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {cases.length > 0 && (
            <>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary text-sm font-medium"
              >
                <option value="all">All Types</option>
                {profile?.role === "lupon" && <option value="my_pangkat">My Pangkat Cases</option>}
                <option value="Lupon">Lupon (Barangay)</option>
                <option value="Non-Lupon">Non-Lupon (Referral)</option>
              </select>

              <select
                aria-label="Case status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary text-sm font-medium"
              >
                {Object.entries(SECRETARY_CASE_FILTERS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>

              <div className="relative w-full sm:w-64">
                <Icon
                  name="search"
                  className="w-4 h-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                />
                <input
                  type="search"
                  placeholder="Search by reference, title, status…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="border border-border rounded-sm pl-9 pr-3 py-2 min-h-11 bg-white w-full focus-visible:outline-3 focus-visible:outline-primary"
                />
              </div>
            </>
          )}
          {canAccessDashboardRoute(profile?.role, "/dashboard/cases/register") && (
            <Link
              href="/dashboard/cases/register"
              className="bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 px-4 py-2 text-sm font-medium whitespace-nowrap"
            >
              + Register Case
            </Link>
          )}
        </div>
      </div>

      {loading && <p className="text-foreground-muted">Loading…</p>}
      {error && <p className="text-danger">{error}</p>}

      {!loading && !error && cases.length === 0 && (
        <p className="text-foreground-muted">No cases found.</p>
      )}
      {!loading && cases.length > 0 && filtered.length === 0 && (
        <p className="text-foreground-muted">No cases match your search/filter criteria.</p>
      )}

      {filtered.length > 0 && (
        <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-primary-light text-left border-b-2 border-brass/40">
              <tr>
                <th className="px-4 py-3 text-xs font-medium tracking-wide uppercase text-foreground-muted">Reference</th>
                <th className="px-4 py-3 text-xs font-medium tracking-wide uppercase text-foreground-muted">Title</th>
                <th className="px-4 py-3 text-xs font-medium tracking-wide uppercase text-foreground-muted">Type</th>
                <th className="px-4 py-3 text-xs font-medium tracking-wide uppercase text-foreground-muted">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => {
                const pangkatFormations = c.pangkat_formations || [];
                const isPangkatMember = pangkatFormations.some(
                  (pf) =>
                    pf.chairperson_id === profile?.id ||
                    pf.secretary_id === profile?.id ||
                    pf.member_id === profile?.id
                );
                return (
                  <tr key={c.id} className="border-t border-border hover:bg-muted/60 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/dashboard/cases/${c.id}`} className="ref-number text-primary hover:underline font-medium">
                        {c.reference_number}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{c.title}</span>
                        {isPangkatMember && (
                          <span className="stamp text-accent bg-accent/10 px-2 py-0.5 rounded-xs text-[10px]">
                            Pangkat Panel
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">{c.type}</td>
                    <td className="px-4 py-3">
                      <span className={`stamp ${STATUS_COLOR[c.status] || "text-foreground-muted"}`}>{c.status}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
