"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import UserPicker from "@/components/UserPicker";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import { punongFacilitators } from "@/lib/punongScheduling";

import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];

export default function SchedulesTab({ caseId, caseData, stage, historyOnly = false, refined = false, onRetryOptions }) {
  const profile = useCurrentProfile();
  const member = profile?.role === "lupon";
  const punong = profile?.role === "punong";
  const types = member ? caseData.luponWorkflow?.scheduleTypes || [] : punong ? caseData.punongWorkflow?.scheduleTypes || [] : refined ? caseData.secretaryWorkflow?.scheduleTypes || [] : [
    "Summons", "Punong Barangay mediation", "Pangkat conciliation", "Follow-up conference",
  ];
  const canManage = !historyOnly && STAFF_ROLES.includes(profile?.role) && types.length > 0;
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [schedules, setSchedules] = useState([]);
  const [form, setForm] = useState({ type: types[0] || "", scheduledAt: "", venue: "Barangay Hall", facilitatorId: "" });
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(true);
  const scheduledAt = Date.parse(form.scheduledAt + "+08:00");
  const valid = types.includes(form.type) && scheduledAt > Date.now() && form.venue.trim().length > 0
    && form.venue.trim().length <= 180 && !/[\x00-\x1f]/.test(form.venue);
  const facilitators = member ? caseData.luponWorkflow?.facilitators
    : punongFacilitators(caseData.type, form.type, caseData.punongWorkflow?.facilitators);

  function load() {
    setLoading(true);
    setLoadError("");
    apiFetch(`/complaints/${caseId}/schedules`)
      .then(setSchedules)
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (inFlight.current || (punong && !valid)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const scheduledDate = form.scheduledAt ? new Date(refined ? form.scheduledAt + "+08:00" : form.scheduledAt).toISOString() : null;
      await apiFetch(`/complaints/${caseId}/schedules`, {
        method: "POST",
        body: JSON.stringify({ ...form, scheduledAt: scheduledDate }),
      });
      setForm({ type: types[0] || "", scheduledAt: "", venue: "Barangay Hall", facilitatorId: "" });
      if (punong) setSuccess("Hearing schedule saved.");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const labelClass = refined ? "text-sm font-medium text-foreground-muted" : "text-xs font-medium tracking-wide uppercase text-foreground-muted";
  const historyTable = (
    <table className="w-full text-sm" aria-label={refined ? "Schedule records" : undefined}>
      <thead className="bg-primary-light text-left">
        <tr>
          <th scope="col" className="px-4 py-2">Type</th>
          <th scope="col" className="px-4 py-2">Date &amp; {refined ? <>Time<small>Asia/Manila</small></> : "time"}</th>
          <th scope="col" className="px-4 py-2">Venue</th>
          <th scope="col" className="px-4 py-2">Facilitator</th>
          <th scope="col" className="px-4 py-2">Status</th>
        </tr>
      </thead>
      <tbody>
        {!schedules.length && <tr><td className="px-4 py-16 text-center text-foreground-muted" colSpan={5}>No schedules yet.</td></tr>}
        {schedules.map((s) => <tr key={s.id} className="border-t">
          <td className="px-4 py-2">{s.type}</td>
          <td className="px-4 py-2">{refined ? manilaDateTime(s.scheduled_at) : new Date(s.scheduled_at).toLocaleString()}</td>
          <td className="px-4 py-2">{s.venue}</td>
          <td className="px-4 py-2">{s.facilitator?.full_name || (refined ? "Not recorded" : "?")}</td>
          <td className="px-4 py-2">{refined ? <span data-case-record-status={s.status}>{s.status || "Not recorded"}</span> : s.status}</td>
        </tr>)}
      </tbody>
    </table>
  );

  return (
    <div className={refined ? styles.schedules : "flex flex-col gap-4"}>
      {refined && <header>
        {historyOnly ? <div className={styles.historyOnlyHeading}>
          <h2 className={styles.overviewHeading}>Case Schedules</h2>
          <span className={styles.readOnlyBadge}>Read-only</span>
        </div> : <h2 className={styles.overviewHeading}>Case Schedules</h2>}
        <p className="text-foreground-muted text-sm">{historyOnly ? "The Non-Lupon workflow has no hearing-scheduling stage. Previously recorded schedules remain available." : member ? "View hearing dates and recorded statuses for your assigned case." : "Review scheduled proceedings and add hearings when the workflow allows."}</p>
      </header>}
      {refined && !historyOnly && !canManage && <aside className={`${styles.scheduleRestriction} ${member ? styles.memberNotice : ""}`} aria-labelledby="schedule-restriction-heading">
        <span aria-hidden="true"><Icon name={member ? "info" : "lock"} /></span>
        <div>
          <h3 id="schedule-restriction-heading">{member ? "Read-only schedule history" : "Scheduling unavailable"}</h3>
          <p>{caseData.punongWorkflow?.scheduleError ? "Scheduling options could not be verified."
            : member ? "Only the assigned Pangkat chairperson can add Pangkat hearings at an eligible stage."
            : "New schedules require an eligible stage and any applicable Pangkat formation."} Existing schedules remain available below.</p>
          <p><strong>Current stage</strong> <span>{stage || "Not recorded"}</span></p>
          {caseData.punongWorkflow?.scheduleError && <button type="button" onClick={onRetryOptions} className="admin-button admin-button-secondary mt-2">Retry scheduling options</button>}
        </div>
      </aside>}
      {canManage && (
      <form onSubmit={handleSubmit} className={refined ? `admin-panel ${styles.card} ${styles.scheduleForm}` : "bg-white/90 rounded-sm border border-border p-5 flex flex-col gap-3"}>
        {refined ? <h3 className={styles.workflowHeading}>Add Case Schedule</h3> : <h2 className="font-display text-lg font-semibold">Add Case Schedule</h2>}
        <div className={refined ? styles.scheduleFields : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"}>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Type</span>
            <select
              value={form.type}
              onChange={(e) => setForm({ ...form, type: e.target.value, ...(punong && { facilitatorId: "" }) })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            >
              {types.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Date &amp; time{refined && " (Asia/Manila)"}</span>
            <input
              type="datetime-local"
              required
              value={form.scheduledAt}
              onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Venue</span>
            <input
              required={refined}
              maxLength={punong ? 180 : undefined}
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Facilitator (optional)</span>
            {member || punong ? <select value={form.facilitatorId}
              onChange={(event) => setForm({ ...form, facilitatorId: event.target.value })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary">
              <option value="">Select facilitator</option>
              {facilitators?.map((person) =>
                <option key={person.id} value={person.id}>{person.full_name}</option>)}
            </select> : <UserPicker
              roles={refined ? (form.type === "Punong Barangay mediation" ? ["punong"] : ["punong", "secretary", "lupon"]) : STAFF_ROLES}
              value={form.facilitatorId}
              onChange={(v) => setForm({ ...form, facilitatorId: v })}
              placeholder="Select facilitator"
            />}
          </label>
        </div>
        <button type="submit" disabled={saving || (punong && !valid)} className={refined ? "admin-button admin-button-primary justify-self-start" : "bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium self-start px-4"}>
          Add schedule
        </button>
      </form>
      )}

      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      {success && <p role="status" className="text-accent text-sm">{success}</p>}
      {refined ? <section className={`admin-panel ${styles.scheduleHistory} ${member ? styles.memberHistory : ""}`} aria-labelledby="schedule-history-heading">
        <header>
          <h3 id="schedule-history-heading" className={styles.workflowHeading}>Schedule History</h3>
          {!loading && !loadError && <span className={styles.scheduleCount}>{schedules.length} {schedules.length === 1 ? "record" : "records"}</span>}
        </header>
        {loading ? <p className={styles.scheduleMessage} role="status">Loading schedules?</p>
          : loadError ? <div className={styles.scheduleMessage}>
            <p className="text-danger" role="alert">Could not load schedules. {loadError}</p>
            <button type="button" className="admin-button admin-button-secondary" onClick={load}>Retry</button>
          </div>
          : schedules.length ? historyTable : <div className={styles.scheduleEmpty}>
            <span aria-hidden="true"><Icon name="calendar" /></span>
            <div><h4>No schedules yet</h4><p>Recorded schedules for this case will appear here.</p></div>
          </div>}
      </section> : <>
        {loadError && <p role="alert" className="text-danger text-sm">{loadError}</p>}
        {loading ? <p className="text-foreground-muted">Loading?</p>
          : <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">{historyTable}</div>}
      </>}
    </div>
  );
}
