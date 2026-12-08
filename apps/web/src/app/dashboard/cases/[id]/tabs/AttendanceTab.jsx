"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch, apiDownload } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import { useCurrentProfile } from "@/lib/useCurrentProfile";

import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });
const PANEL_ROLES = [["chairperson", "Chairperson"], ["secretary", "Secretary"], ["member", "Member"]];
const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];

function CheckBadge() {
  return (
    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-accent text-white shrink-0">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="w-2.5 h-2.5">
        <polyline points="20 6 9 17 4 12" />
      </svg>
    </span>
  );
}

function AttendanceSelect({ value, onChange, explicit }) {
  return (
    <div className="relative">
      <select
        value={value}
        required={explicit}
        onChange={onChange}
        className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white w-full focus-visible:outline-3 focus-visible:outline-primary"
      >
        {explicit && <option value="">Select attendance</option>}
        <option>Present</option>
        <option>Absent</option>
        <option>Excused</option>
      </select>
      {value === "Present" && (
        <span className="absolute right-8 top-1/2 -translate-y-1/2 pointer-events-none">
          <CheckBadge />
        </span>
      )}
    </div>
  );
}

function AttendanceBadge({ value, refined }) {
  return (
    <span className="inline-flex items-center gap-1.5" data-case-record-status={refined ? value : undefined}>
      {value === "Present" && <CheckBadge />}
      {value || (refined ? "Not recorded" : "—")}
    </span>
  );
}

export default function AttendanceTab({ caseId, caseData, stage, historyOnly = false, refined = false }) {
  const profile = useCurrentProfile();
  const member = profile?.role === "lupon";
  const unscheduledAllowed = profile?.role === "punong" && caseData.type !== "Lupon";
  const canManage = !historyOnly && STAFF_ROLES.includes(profile?.role)
    && (profile?.role !== "lupon" || (caseData?.pangkatPosition === "secretary"
      && caseData.type === "Lupon" && caseData.status !== "Closed" && caseData.workflow_stage === "Pangkat conciliation")) && (!refined || (caseData.status !== "Closed" && stage !== "Closed"));
  const inFlight = useRef(false);
  const fileInput = useRef(null);
  const [saving, setSaving] = useState(false);
  const [records, setRecords] = useState([]);
  const [schedules, setSchedules] = useState([]);
  const [formations, setFormations] = useState([]);
  const [hearingError, setHearingError] = useState("");
  const [formationError, setFormationError] = useState("");
  const [loadingHearings, setLoadingHearings] = useState(true);
  const [loadingFormations, setLoadingFormations] = useState(true);
  const [historyError, setHistoryError] = useState("");
  const [pangkatAttendance, setPangkatAttendance] = useState({
    chairperson: refined ? "" : "Present",
    secretary: refined ? "" : "Present",
    member: refined ? "" : "Present",
  });
  const [file, setFile] = useState(null);
  const [form, setForm] = useState({
    scheduleId: "",
    complainantAttendance: refined ? "" : "Present",
    respondentAttendance: refined ? "" : "Present",
    result: "Complete",
    remarks: "",
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const availableSchedules = refined ? schedules.filter((schedule) =>
    ["Scheduled", "Completed"].includes(schedule.status) && Date.parse(schedule.scheduled_at) <= Date.now()
      && (profile?.role !== "lupon" || ["Pangkat conciliation", "Pangkat Hearing"].includes(schedule.type))) : schedules;
  const selectedSchedule = availableSchedules.find((schedule) => schedule.id === form.scheduleId);
  const isPangkat = !unscheduledAllowed && ["Pangkat conciliation", "Pangkat Hearing"].includes(selectedSchedule?.type);
  const hearingDay = isPangkat ? manilaDay.format(new Date(selectedSchedule.scheduled_at)) : null;
  const priorFormations = hearingDay ? formations.filter(({ formation_date }) => formation_date && formation_date <= hearingDay)
    .sort((a, b) => b.formation_date.localeCompare(a.formation_date)) : [];
  const pangkat = refined ? priorFormations[0] : formations[0];
  const panelMembers = PANEL_ROLES.map(([key, label]) => ({ key, label, name: pangkat?.[key]?.full_name, id: pangkat?.[`${key}_id`] }));
  const recordPanel = refined ? isPangkat && Boolean(pangkat) : Boolean(pangkat);
  const verifiedPanel = recordPanel && priorFormations[0]?.formation_date !== priorFormations[1]?.formation_date
    && panelMembers.every(({ name, id }) => name && id) && new Set(panelMembers.map(({ id }) => id)).size === 3;
  const panelIssue = refined && isPangkat && (loadingFormations || formationError || !verifiedPanel);
  const ready = (selectedSchedule || (unscheduledAllowed && form.scheduleId === "unscheduled")) && form.complainantAttendance && form.respondentAttendance
    && !panelIssue && (!isPangkat || panelMembers.every(({ key }) => pangkatAttendance[key]));
  const restriction = !canManage ? (member
    ? "Only the designated Pangkat secretary can record attendance during conciliation on an open case."
    : "Attendance is read-only for this case.")
    : hearingError ? "Hearing eligibility could not be verified."
    : !availableSchedules.length && !unscheduledAllowed ? "Recording opens when an eligible hearing for this case has reached its scheduled time."
    : "";
  const showForm = canManage && (!refined || (!loadingHearings && !restriction));
  const labelClass = refined ? "text-sm font-medium text-foreground-muted" : "text-xs font-medium tracking-wide uppercase text-foreground-muted";

  function load() {
    setLoading(true);
    setHistoryError("");
    apiFetch(`/complaints/${caseId}/attendance`)
      .then(setRecords)
      .catch((err) => setHistoryError(err.message))
      .finally(() => setLoading(false));
  }

  function loadHearings() {
    setLoadingHearings(true);
    setHearingError("");
    apiFetch(`/complaints/${caseId}/schedules`)
      .then(setSchedules)
      .catch((err) => setHearingError(err.message))
      .finally(() => setLoadingHearings(false));
  }

  function loadFormations() {
    setLoadingFormations(true);
    setFormationError("");
    apiFetch(`/complaints/${caseId}/pangkat`)
      .then(setFormations)
      .catch((err) => setFormationError(err.message))
      .finally(() => setLoadingFormations(false));
  }

  useEffect(() => {
    load();
    loadHearings();
    if (!historyOnly) loadFormations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId, historyOnly]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (inFlight.current || (refined && !ready)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const scheduleId = form.scheduleId === "unscheduled" ? "" : form.scheduleId;
      const luponAttendance = recordPanel ? panelMembers
        .filter(({ name }) => name)
        .map(({ key, label, name }) => `${name} (${label}): ${pangkatAttendance[key]}`)
        .join("; ") : "";

      if (file) {
        const formData = new FormData();
        formData.append("scheduleId", scheduleId);
        formData.append("complainantAttendance", form.complainantAttendance);
        formData.append("respondentAttendance", form.respondentAttendance);
        formData.append("luponAttendance", luponAttendance);
        formData.append("result", form.result);
        formData.append("remarks", form.remarks);
        formData.append("file", file);

        await apiFetch(`/complaints/${caseId}/attendance`, {
          method: "POST",
          body: formData,
        });
      } else {
        await apiFetch(`/complaints/${caseId}/attendance`, {
          method: "POST",
          body: JSON.stringify({ ...form, scheduleId, luponAttendance }),
        });
      }

      setForm({ ...form, scheduleId: "", remarks: "",
        ...(refined && { complainantAttendance: "", respondentAttendance: "" }),
      });
      if (refined) setPangkatAttendance({ chairperson: "", secretary: "", member: "" });
      if (fileInput.current) fileInput.current.value = "";
      setFile(null);
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const historyTable = (
    <table className="w-full text-sm" aria-label={refined ? "Attendance records" : undefined}>
      <thead className="bg-primary-light text-left">
        <tr>
          {refined && <th className="px-4 py-2">Hearing</th>}
          <th className="px-4 py-2">Complainant</th>
          <th className="px-4 py-2">Respondent</th>
          <th className="px-4 py-2">{refined ? "Pangkat" : "Lupon"}</th>
          <th className="px-4 py-2">Remarks</th>
          <th className="px-4 py-2">{refined ? "Attachment" : "Snapshot / Signed Page"}</th>
        </tr>
      </thead>
      <tbody>
        {records.length === 0 && (
          <tr>
            <td className="px-4 py-16 text-center text-foreground-muted" colSpan={refined ? 6 : 5}>
              No attendance recorded yet.
            </td>
          </tr>
        )}
        {records.map((r) => {
          const hearing = schedules.find((schedule) => schedule.id === r.schedule_id);
          return <tr key={r.id} className="border-t">
            {refined && <td>
              {hearing ? <>{hearing.type}<br />{manilaDateTime(hearing.scheduled_at)}</> : "Not recorded"}
              {profile?.role === "punong" && <small className="block text-foreground-muted">Recorded {manilaDateTime(r.created_at)}</small>}
            </td>}
            <td className="px-4 py-2">
              <AttendanceBadge refined={refined} value={r.complainant_attendance} />
            </td>
            <td className="px-4 py-2">
              <AttendanceBadge refined={refined} value={r.respondent_attendance} />
            </td>
            <td className="px-4 py-2">
              {r.lupon_attendance ? (
                <ul className="space-y-0.5">
                  {r.lupon_attendance.split("; ").map((line, i) => (
                    <li key={i} className="flex items-center gap-1.5">
                      {line.trim().endsWith("Present") && <CheckBadge />}
                      {line}
                    </li>
                  ))}
                </ul>
              ) : (
                "—"
              )}
            </td>
            <td className="px-4 py-2">{r.remarks}</td>
            <td className="px-4 py-2">
              {r.attachment_path && refined ? (
                <button type="button" className="text-primary font-medium hover:underline text-left" onClick={() =>
                  apiDownload(`/complaints/${caseId}/attendance/${r.id}/attachment`, r.original_filename)
                    .catch((err) => setError(err.message))} aria-label={`Download attachment${r.original_filename ? `: ${r.original_filename}` : ""}`}>Download</button>
              ) : r.attachment_path ? (
                <a
                  href={`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/complaints/${caseId}/attendance/${r.id}/attachment`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-primary hover:underline font-medium text-xs bg-primary/10 px-2 py-1 rounded-sm"
                >
                  📸 View Snapshot ({r.original_filename || "Record"})
                </a>
              ) : (
                <span className="text-foreground-muted text-xs">— No file attached</span>
              )}
            </td>
          </tr>;
        })}
      </tbody>
    </table>
  );

  return (
    <div className={refined ? styles.schedules : "flex flex-col gap-4"}>
      {refined && <header>
        {historyOnly ? <div className={styles.historyOnlyHeading}>
          <h2 className={styles.overviewHeading}>Attendance &amp; Proceedings</h2>
          <span className={styles.readOnlyBadge}>Read-only</span>
        </div> : <h2 className={styles.overviewHeading}>Attendance &amp; Proceedings</h2>}
        <p className="text-sm text-foreground-muted">{historyOnly ? "The Non-Lupon workflow has no hearing-attendance stage. Previously recorded attendance and proceedings remain available." : member && !canManage
          ? "View attendance and proceedings recorded for your assigned case."
          : "Record who attended an eligible hearing and document what took place."}</p>
      </header>}
      {refined && loadingHearings && canManage && <p role="status">Checking eligible hearings…</p>}
      {refined && !historyOnly && (!loadingHearings || !canManage) && restriction && <aside className={`${styles.scheduleRestriction} ${member && !hearingError ? styles.memberNotice : ""}`} aria-labelledby="attendance-restriction-heading">
        <span aria-hidden="true"><Icon name={member && !hearingError ? "info" : "lock"} /></span>
        <div>
          <h3 id="attendance-restriction-heading">{member && !hearingError ? "Read-only attendance history" : "Recording unavailable"}</h3>
          <p>{restriction}</p>
          <p><strong>Current stage</strong> {stage || "Not recorded"}</p>
          {hearingError && canManage && <button type="button" className="admin-button admin-button-secondary mt-2" onClick={loadHearings}>Retry</button>}
        </div>
      </aside>}
      {showForm && (
      <form onSubmit={handleSubmit} className={refined ? `admin-panel ${styles.card} ${styles.scheduleForm}` : "bg-white/90 rounded-sm border border-border p-5 flex flex-col gap-3"}>
        {refined ? <h3 className={styles.workflowHeading}>Record Attendance &amp; Proceedings</h3> : <h2 className="font-display text-lg font-semibold">Record Attendance &amp; Proceedings</h2>}
        <div className={refined ? styles.attendanceFields : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"}>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>{refined ? "Hearing Schedule (Asia/Manila)" : "Schedule"}</span>
            <select
              value={form.scheduleId}
              required={refined}
              onChange={(e) => {
                setForm({ ...form, scheduleId: e.target.value });
                if (refined) setPangkatAttendance({ chairperson: "", secretary: "", member: "" });
              }}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            >
              <option value="">{refined ? "Select a hearing schedule" : "No specific schedule"}</option>
              {unscheduledAllowed && <option value="unscheduled">Unscheduled proceeding</option>}
              {availableSchedules.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.type} — {refined ? manilaDateTime(s.scheduled_at) : new Date(s.scheduled_at).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Complainant attendance</span>
            <AttendanceSelect explicit={refined}
              value={form.complainantAttendance}
              onChange={(e) => setForm({ ...form, complainantAttendance: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Respondent attendance</span>
            <AttendanceSelect explicit={refined}
              value={form.respondentAttendance}
              onChange={(e) => setForm({ ...form, respondentAttendance: e.target.value })}
            />
          </label>
        </div>

        {panelIssue && <div>
          <p role="status">{loadingFormations ? "Checking the assigned Pangkat…" : formationError
            ? "Could not verify the assigned Pangkat." : "A single complete Pangkat assignment could not be verified for this hearing."}</p>
          {formationError && <button type="button" className="admin-button admin-button-secondary mt-2" onClick={loadFormations}>Retry</button>}
        </div>}
        {recordPanel && (!refined || !panelIssue) && (
          <fieldset>
            <legend className={labelClass}>Pangkat attendance</legend>
            <div className={refined ? `${styles.attendanceFields} mt-1` : "grid grid-cols-1 sm:grid-cols-3 gap-3 mt-1"}>
              {panelMembers.map(
                ({ key, label, name }) =>
                  name && (
                    <label key={key} className="flex flex-col gap-1">
                      <span className="text-xs text-foreground-muted">
                        {label} — {name}
                      </span>
                      <AttendanceSelect explicit={refined}
                        value={pangkatAttendance[key]}
                        onChange={(e) => setPangkatAttendance({ ...pangkatAttendance, [key]: e.target.value })}
                      />
                    </label>
                  )
              )}
            </div>
          </fieldset>
        )}

        <label className="flex flex-col gap-1">
          <span className={labelClass}>{refined ? "Remarks / Proceedings Summary" : "Remarks / Summary"}</span>
          <textarea
            value={form.remarks}
            onChange={(e) => setForm({ ...form, remarks: e.target.value })}
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            placeholder="Key agreements or summary of proceedings..."
          />
        </label>

        {refined ? <div>
          <p className={labelClass}>Session photo or scanned record (optional)</p>
          <input ref={fileInput} type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp"
            onChange={(event) => setFile(event.target.files?.[0] || null)} />
          <div className={styles.attachmentControl}>
            <button type="button" className="admin-button admin-button-secondary" onClick={() => fileInput.current?.click()}>
              <Icon name="upload" /> {file ? "Replace attachment" : "Choose attachment"}
            </button>
            <span role="status">{file?.name || "PDF, PNG, JPEG or WebP up to 10 MB"}</span>
            {file && <button type="button" className="admin-button admin-button-secondary" onClick={() => {
              fileInput.current.value = "";
              setFile(null);
            }}>Clear selection</button>}
          </div>
        </div> : <label className="flex flex-col gap-1">
          <span className={labelClass}>
            📸 Attach Session Photo / Scanned Record Book (Optional)
          </span>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="border border-border rounded-sm px-3 py-2 bg-white text-sm focus-visible:outline-3 focus-visible:outline-primary"
          />
        </label>}

        <button type="submit" disabled={saving || (refined && !ready)}
          className={refined ? "admin-button admin-button-primary justify-self-end" : "bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium self-start px-4"}>
          {refined ? (saving ? "Recording…" : "Record Attendance & Proceedings") : "Record attendance & proceedings"}
        </button>
      </form>
      )}

      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      {refined && <section className={`admin-panel ${styles.scheduleHistory} ${member ? styles.memberHistory : ""}`} aria-labelledby="attendance-history-heading">
        <header>
          <h3 id="attendance-history-heading" className={styles.workflowHeading}>Attendance History</h3>
          {!loading && !historyError && <span className={styles.scheduleCount}>{records.length} {records.length === 1 ? "record" : "records"}</span>}
        </header>
        {loading ? <p className={styles.scheduleMessage} role="status">Loading attendance…</p>
          : historyError ? <div className={styles.scheduleMessage}>
            <p className="text-danger" role="alert">Could not load attendance history. {historyError}</p>
            <button type="button" className="admin-button admin-button-secondary" onClick={load}>Retry</button>
          </div> : !records.length ? <div className={styles.scheduleEmpty}>
            <span aria-hidden="true"><Icon name="users" /></span>
            <div><h4>No attendance recorded</h4><p>Saved attendance and proceedings will appear here.</p></div>
          </div> : historyTable}
      </section>}
      {!refined && <>
        {historyError && <p role="alert" className="text-danger text-sm">{historyError}</p>}
        {loading ? <p className="text-foreground-muted">Loading…</p>
          : <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">{historyTable}</div>}
      </>}
    </div>
  );
}
