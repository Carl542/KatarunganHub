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
import SecretaryCaseOverview from "./tabs/SecretaryCaseOverview";
import SecretaryCaseWorkflow from "./tabs/SecretaryCaseWorkflow";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { canAccessDashboardRoute } from "@/lib/dashboardPermissions";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import styles from "./SecretaryCaseDetails.module.css";

const NON_LUPON_TABS = ["Overview", "Workflow", "Schedules", "Attendance", "Documents"];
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
  const [selectedTab, setTab] = useState(validInitialTab);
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
      <div role="alert" className="bg-rose-50 border border-rose-200 rounded-md p-6 max-w-xl my-4 text-rose-700 font-medium text-sm">
        {error}
        {profile?.role === "punong" && <button type="button" onClick={load} className="admin-button admin-button-secondary mt-2 block">Retry</button>}
      </div>
    );
  }

  if (!caseData) return null;

  const hasWorkflow = caseData.type === "Lupon" || caseData.type === "Non-Lupon";
  const isCaseParty = ["complainant", "respondent"].includes(profile?.role);
  const secretary = profile?.role === "secretary";
  const punong = profile?.role === "punong";
  const luponMember = profile?.role === "lupon";
  const nonLupon = (secretary || luponMember) && caseData.type === "Non-Lupon";
  const refined = punong || luponMember || nonLupon || (secretary && caseData.type === "Lupon");
  const tabs = nonLupon || (luponMember && caseData.type !== "Lupon") ? NON_LUPON_TABS : TABS;
  const tab = tabs.includes(selectedTab) ? selectedTab : "Overview";
  const returnTo = searchParams?.get("returnTo");
  const backHref = isCaseParty ? "/dashboard/my-cases"
    : (secretary || profile?.role === "punong") && /^\/dashboard\/cases\?[^#\r\n]*$/.test(returnTo || "") ? returnTo : "/dashboard/cases";
  const backLabel = isCaseParty ? "Back to My Cases" : luponMember ? "Back to Assigned Cases" : "Back to Cases";
  const workflow = punong ? caseData.punongWorkflow : luponMember ? caseData.luponWorkflow : caseData.secretaryWorkflow;
  const stage = workflow ? workflow.stage : caseData.workflow_stage;

  function tabKeys(event) {
    const steps = { ArrowLeft: -1, ArrowRight: 1 };
    const index = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : Object.hasOwn(steps, event.key) ? (tabs.indexOf(tab) + steps[event.key] + tabs.length) % tabs.length : null;
    if (index === null) return;
    event.preventDefault();
    setTab(tabs[index]);
    event.currentTarget.querySelectorAll("button")[index]?.focus();
  }

  return (
    <div className={refined ? `${styles.page} ${luponMember ? styles.luponMember : ""}` : "flex flex-col gap-6 max-w-7xl mx-auto pb-12 text-slate-800"}>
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
              href={`/dashboard/cases/${id}/print${nonLupon ? "?type=Case%20Summary" : ""}`}
              target="_blank"
              className={refined ? "admin-button admin-button-secondary" : "border border-slate-300 rounded-md px-3.5 py-2 flex items-center gap-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-xs"}
            >
              <Icon name="file-text" className={refined ? "size-4" : "w-4 h-4 text-slate-600"} />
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
        {tabs.map((t) => (
          <button
            key={t}
            id={refined ? `case-tab-${t}` : undefined}
            role={refined ? "tab" : undefined}
            aria-selected={refined ? tab === t : undefined}
            aria-controls={refined ? "active-case-panel" : undefined}
            tabIndex={refined ? (tab === t ? 0 : -1) : undefined}
            onClick={() => setTab(t)}
            className={refined ? styles.caseTab : `px-4 py-2.5 text-sm font-semibold border-b-2 transition-all ${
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
      {tab === "Overview" && (refined ? <SecretaryCaseOverview caseData={caseData} stage={stage} showStatus={punong} /> : (
        <div className="bg-white rounded-lg border border-slate-200 p-6 max-w-3xl flex flex-col gap-5 shadow-xs">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-1.5">Narrative</h2>
            <p className="text-slate-800 text-sm sm:text-base leading-relaxed font-normal bg-slate-50/60 border border-slate-200 rounded-md p-4">
              {caseData.narrative || "No narrative encoded."}
            </p>
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider mb-1.5">Relief Requested</h2>
            <p className="text-slate-800 text-sm sm:text-base leading-relaxed font-normal bg-slate-50/60 border border-slate-200 rounded-md p-4">
              {caseData.relief || "No specific relief recorded."}
            </p>
          </div>
        </div>
      ))}

      {tab === "Workflow" && hasWorkflow && (refined
        ? <SecretaryCaseWorkflow caseData={caseData} stage={stage} member={luponMember} workflow={workflow} onUpdated={(warning) => { setHistoryWarning(warning); load(); }} />
        : <WorkflowTab caseId={id} caseData={caseData} onUpdated={load} />)}
      {tab === "Workflow" && (luponMember || punong) && !hasWorkflow && <section className={`admin-panel ${styles.card}`}>
        <h2 className={styles.workflowHeading}>Case Workflow</h2>
        <p className={styles.workflowEmpty}>{punong ? "Workflow transitions are unavailable until this case is classified." : "Track the progress of your assigned case. No workflow stage has been recorded."}</p>
      </section>}
      {tab === "Schedules" && <SchedulesTab caseId={id} caseData={caseData} stage={stage} historyOnly={nonLupon} refined={refined} onRetryOptions={load} />}
      {tab === "Pangkat" && <PangkatTab caseId={id} caseData={caseData} stage={stage} refined={refined} member={luponMember} onFormed={punong ? () => {
        apiFetch(`/complaints/${id}`).then((updated) => setCaseData((current) => current?.id === updated.id ? updated : current))
          .catch(() => setHistoryWarning("The formation was saved. Reload the case to refresh scheduling options."));
      } : undefined} />}
      {tab === "Attendance" && <AttendanceTab caseId={id} caseData={caseData} stage={stage} historyOnly={nonLupon} refined={refined || profile?.role === "lupon"} />}
      {tab === "Documents" && <DocumentsTab caseId={id} caseData={caseData} nonLupon={nonLupon} refined={refined} />}
      </div>
    </div>
  );
}
