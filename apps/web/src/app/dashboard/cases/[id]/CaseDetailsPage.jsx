"use client";

import { useEffect, useState, use } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { apiFetch } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import SchedulesTab from "./tabs/SchedulesTab";
import PangkatTab from "./tabs/PangkatTab";
import AttendanceTab from "./tabs/AttendanceTab";
import DocumentsTab from "./tabs/DocumentsTab";
import WorkflowTab from "./tabs/WorkflowTab";
import SecretaryLuponWorkflow from "./tabs/SecretaryLuponWorkflow";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { canAccessDashboardRoute } from "@/lib/dashboardPermissions";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import { manilaDateTime } from "./caseDate";
import styles from "./SecretaryCaseDetails.module.css";

const TABS = ["Overview", "Workflow", "Schedules", "Pangkat", "Attendance", "Documents"];

export default function CaseDetailsPage({ params }) {
  const { id } = use(params);
  const profile = useCurrentProfile();
  const searchParams = useSearchParams();
  const initialTabParam = searchParams ? searchParams.get("tab") : null;
  const validInitialTab = TABS.includes(initialTabParam) ? initialTabParam : "Overview";

  const [caseData, setCaseData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(validInitialTab);
  const [historyWarning, setHistoryWarning] = useState("");

  function load() {
    setLoading(true);
    apiFetch(`/complaints/${id}`)
      .then((data) => {
        setCaseData(data);
        setError("");
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (initialTabParam && TABS.includes(initialTabParam)) {
      setTab(initialTabParam);
    }
  }, [initialTabParam]);

  if (loading) {
    return (
      <div className="p-12 text-center text-slate-500 flex flex-col items-center gap-3">
        <Icon name="refresh-cw" className="w-6 h-6 animate-spin text-blue-600" />
        <p className="text-sm font-medium">Loading case details…</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-md p-6 max-w-xl my-4 text-rose-700 font-medium text-sm">
        {error}
      </div>
    );
  }

  if (!caseData) return null;

  const hasWorkflow = caseData.type === "Lupon" || caseData.type === "Non-Lupon";
  const isCaseParty = ["complainant", "respondent"].includes(profile?.role);
  const secretary = profile?.role === "secretary";
  const refined = secretary && caseData.type === "Lupon";
  const returnTo = searchParams?.get("returnTo");
  const backHref = isCaseParty ? "/dashboard/my-cases"
    : secretary && /^\/dashboard\/cases\?[^#\r\n]*$/.test(returnTo || "") ? returnTo : "/dashboard/cases";
  const backLabel = isCaseParty ? "Back to My Cases" : "Back to Cases";
  const metadata = [
    ["Reference", caseData.reference_number], ["Case type", caseData.type], ["Filed at (Asia/Manila)", manilaDateTime(caseData.filed_at)],
    ["Category", caseData.category?.name], ["Current stage", caseData.workflow_stage],
    ["Complainant", caseData.complainant?.full_name], ["Respondent", caseData.respondent?.full_name],
  ];

  function tabKeys(event) {
    const steps = { ArrowLeft: -1, ArrowRight: 1 };
    const index = event.key === "Home" ? 0 : event.key === "End" ? TABS.length - 1
      : Object.hasOwn(steps, event.key) ? (TABS.indexOf(tab) + steps[event.key] + TABS.length) % TABS.length : null;
    if (index === null) return;
    event.preventDefault();
    setTab(TABS[index]);
    event.currentTarget.querySelectorAll("button")[index]?.focus();
  }

  return (
    <div className={refined ? styles.page : "flex flex-col gap-6 max-w-7xl mx-auto pb-12 text-slate-800"}>
      {/* Top Title & Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight [overflow-wrap:anywhere]">
            {caseData.title}
          </h1>
          <div className="text-sm text-slate-500 mt-1 flex items-center gap-2 flex-wrap font-medium">
            <span className="font-mono text-slate-800 font-bold">{caseData.reference_number}</span>
            <span aria-hidden="true">·</span>
            <span>{caseData.type}</span>
            {refined ? <SecretaryCaseStatus status={caseData.status} /> : <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-semibold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
              {caseData.status}
            </span>}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canAccessDashboardRoute(profile?.role, "/dashboard/cases/[id]/print") && (
            <Link
              href={`/dashboard/cases/${id}/print`}
              target="_blank"
              className={refined ? "admin-button admin-button-secondary" : "border border-slate-300 rounded-md px-3.5 py-2 flex items-center gap-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"}
            >
              <Icon name="file-text" className="w-4 h-4 text-slate-600" />
              Print
            </Link>
          )}
          <Link
            href={backHref}
            className={refined ? "admin-button admin-button-primary" : "bg-blue-600 text-white rounded-md px-4 py-2 flex items-center gap-2 text-sm font-semibold hover:bg-blue-700 transition-colors shadow-xs"}
          >
            <Icon name="chevron-right" className="w-4 h-4 rotate-180" />
            {backLabel}
          </Link>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className={refined ? styles.tabs : "flex items-center gap-2 border-b border-slate-200"}
        role={refined ? "tablist" : undefined} aria-label={refined ? "Case Details" : undefined} onKeyDown={refined ? tabKeys : undefined}>
        {TABS.map((t) => (
          <button
            key={t}
            id={refined ? `case-tab-${t}` : undefined}
            role={refined ? "tab" : undefined}
            aria-selected={refined ? tab === t : undefined}
            aria-controls={refined ? "active-case-panel" : undefined}
            tabIndex={refined ? (tab === t ? 0 : -1) : undefined}
            onClick={() => setTab(t)}
            className={`px-4 py-2.5 text-sm font-semibold border-b-2 transition-all ${
              tab === t
                ? "border-blue-600 text-blue-600 bg-blue-50/40 rounded-t-md"
                : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {historyWarning && <p role="alert" className="text-danger">{historyWarning}</p>}
      <div id={refined ? "active-case-panel" : undefined} role={refined ? "tabpanel" : undefined}
        aria-labelledby={refined ? `case-tab-${tab}` : undefined} className={refined ? styles.panel : undefined}>
      {tab === "Overview" && (
        <div className={refined ? `admin-panel ${styles.card} ${styles.stack}` : "bg-white rounded-lg border border-slate-200 p-6 max-w-3xl flex flex-col gap-5 shadow-xs"}>
          {refined && <><h2 className="font-display text-lg font-semibold">Case Overview</h2>
            <dl className={styles.metadataGrid}>{metadata.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value || "Not recorded"}</dd></div>)}</dl>
          </>}
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-1.5">Narrative</h2>
            <p className="text-slate-800 text-sm sm:text-base leading-relaxed font-normal bg-slate-50/60 border border-slate-200 rounded-md p-4" style={refined ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}>
              {caseData.narrative || (refined ? "Not recorded" : "No narrative encoded.")}
            </p>
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-1.5">Relief Requested</h2>
            <p className="text-slate-800 text-sm sm:text-base leading-relaxed font-normal bg-slate-50/60 border border-slate-200 rounded-md p-4" style={refined ? { whiteSpace: "pre-wrap", overflowWrap: "anywhere" } : undefined}>
              {caseData.relief || (refined ? "Not recorded" : "No specific relief recorded.")}
            </p>
          </div>
        </div>
      )}

      {tab === "Workflow" && hasWorkflow && (refined
        ? <SecretaryLuponWorkflow caseData={caseData} onUpdated={(warning) => { setHistoryWarning(warning); load(); }} />
        : <WorkflowTab caseId={id} caseData={caseData} onUpdated={load} />)}
      {tab === "Schedules" && <SchedulesTab caseId={id} caseData={caseData} refined={refined} />}
      {tab === "Pangkat" && <PangkatTab caseId={id} caseData={caseData} refined={refined} />}
      {tab === "Attendance" && <AttendanceTab caseId={id} caseData={caseData} refined={refined} />}
      {tab === "Documents" && <DocumentsTab caseId={id} refined={refined} />}
      </div>
    </div>
  );
}
