"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import UserPicker from "@/components/UserPicker";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import { LUPON_STAGES } from "@/lib/workflowDisplay";
import { manilaCalendarDate } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
// Mirrors backend/src/routes/pangkat.js requireRole("punong", "secretary") —
// only these two roles may create a Pangkat Formation record.
const CAN_MANAGE_ROLES = ["punong", "secretary"];
const MEMBER_FIELDS = ["chairpersonId", "secretaryId", "memberId"];

export default function PangkatTab({ caseId, caseData, stage, refined = false, member = false, onFormed }) {
  const profile = useCurrentProfile();
  const canManage = CAN_MANAGE_ROLES.includes(profile?.role)
    && (!refined || (caseData.type === "Lupon" && stage === "Pangkat formation" && caseData.status !== "Closed"));
  const [members, setMembers] = useState(null);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [formations, setFormations] = useState([]);
  const [form, setForm] = useState({
    formationDate: "",
    chairpersonId: "",
    secretaryId: "",
    memberId: "",
    conflictNotes: "",
  });
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    setHistoryError("");
    apiFetch(`/complaints/${caseId}/pangkat`)
      .then(setFormations)
      .catch((err) => setHistoryError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  useEffect(() => {
    if (!refined || !canManage) return;
    const controller = new AbortController();
    const date = form.formationDate ? `?date=${encodeURIComponent(form.formationDate)}` : "";
    setMembers(null);
    setError("");
    apiFetch(`/complaints/${caseId}/pangkat/eligible-members${date}`, { signal: controller.signal })
      .then((rows) => { if (!controller.signal.aborted) setMembers(rows); })
      .catch((err) => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [refined, canManage, caseId, form.formationDate]);

  const stageIndex = LUPON_STAGES.indexOf(stage);
  const earlyFormation = member && formations.length > 0 && stageIndex >= 0
    && stageIndex < LUPON_STAGES.indexOf("Pangkat formation");
  const eligibleMembers = members || [];
  const hasEligibleSelection = MEMBER_FIELDS.every((key) => eligibleMembers.some(({ id }) => id === form[key]))
    && new Set(MEMBER_FIELDS.map((key) => form[key])).size === MEMBER_FIELDS.length;
  const ready = Boolean(form.formationDate && hasEligibleSelection);
  const labelClass = refined ? "text-sm font-medium text-foreground-muted" : "text-xs font-medium tracking-wide uppercase text-foreground-muted";

  function memberPicker(key, label) {
    const update = (value) => setForm({ ...form, [key]: value });
    return refined ? <select required disabled={!form.formationDate || !members || saving} value={form[key]} onChange={(event) => update(event.target.value)}
      className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white">
      <option value="">{label}</option>
      {eligibleMembers.map(({ id, name }) => <option key={id} value={id}
        disabled={MEMBER_FIELDS.some((field) => field !== key && form[field] === id)}>{name}</option>)}
    </select> : <UserPicker required roles={STAFF_ROLES} value={form[key]} onChange={update} placeholder={label} />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (inFlight.current) return;
    if (refined && !ready) {
      setError("Enter a formation date and select three distinct eligible Lupon members.");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await apiFetch(`/complaints/${caseId}/pangkat`, { method: "POST", body: JSON.stringify(form) });
      setForm({ formationDate: "", chairpersonId: "", secretaryId: "", memberId: "", conflictNotes: "" });
      load();
      onFormed?.();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  const historyTable = <table className="w-full text-sm" aria-label={refined ? "Pangkat formation records" : undefined}>
    <thead className="bg-primary-light text-left">
      <tr>
        <th scope="col" className="px-4 py-2">{refined ? "Formation Date" : "Date"}</th>
        <th scope="col" className="px-4 py-2">Chairperson</th>
        <th scope="col" className="px-4 py-2">Secretary</th>
        <th scope="col" className="px-4 py-2">Member</th>
        <th scope="col" className="px-4 py-2">Acceptance</th>
        {refined && <th scope="col">Conflict Review Notes</th>}
      </tr>
    </thead>
    <tbody>
      {!formations.length && <tr><td className="px-4 py-16 text-center text-foreground-muted" colSpan={5}>No Pangkat formation recorded yet.</td></tr>}
      {formations.map((f) => <tr key={f.id} className="border-t">
        <td className="px-4 py-2">{member || profile?.role === "punong" ? manilaCalendarDate(f.formation_date) : f.formation_date || (refined ? "Not recorded" : "")}</td>
        <td className="px-4 py-2">{f.chairperson?.full_name || (refined ? "Not recorded" : "—")}</td>
        <td className="px-4 py-2">{f.secretary?.full_name || (refined ? "Not recorded" : "—")}</td>
        <td className="px-4 py-2">{f.member?.full_name || (refined ? "Not recorded" : "—")}</td>
        <td className="px-4 py-2">{refined ? <span data-case-record-status={f.acceptance_status}>{f.acceptance_status || "Not recorded"}</span> : f.acceptance_status}</td>
        {refined && <td className={styles.narrative}>{f.conflict_notes || "Not recorded"}</td>}
      </tr>)}
    </tbody>
  </table>;

  return (
    <div className={refined ? styles.schedules : "flex flex-col gap-4"}>
      {refined && <header>
        <h2 className={styles.overviewHeading}>Pangkat Formation</h2>
        <p className="text-foreground-muted text-sm">{member ? "View recorded Pangkat panels for your assigned case." : "Review recorded panels and form a Pangkat when the case reaches the formation stage."}</p>
      </header>}
      {refined && !canManage && <aside className={`${styles.scheduleRestriction} ${member ? styles.memberNotice : ""}`} aria-labelledby="pangkat-restriction-heading">
        <span aria-hidden="true"><Icon name={member ? "info" : "lock"} /></span>
        <div>
          <h3 id="pangkat-restriction-heading">{member ? "Read-only formation history" : "Formation unavailable"}</h3>
          <p>{member ? "Formation history is read-only for Lupon members." : "A Pangkat can be recorded only during the Pangkat formation stage of an open Lupon case. Formation history is read-only."}</p>
          <p><strong>Current stage</strong> <span>{stage || "Not recorded"}</span></p>
        </div>
      </aside>}
      {earlyFormation && <p className={styles.formationMismatch}>
        A formation record exists, but the case is still at {stage}. The record is shown as history and does not advance the workflow.
      </p>}
      {canManage && (
      <form onSubmit={handleSubmit} className={refined ? `admin-panel ${styles.card} ${styles.scheduleForm}` : "bg-white/90 rounded-sm border border-border p-5 flex flex-col gap-3"}>
        {refined ? <h3 className={styles.workflowHeading}>Record Formation</h3> : <h2 className="font-display text-lg font-semibold">Pangkat Formation</h2>}
        <div className={refined ? styles.scheduleFields : "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"}>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>{refined ? "Formation Date" : "Formation date"}</span>
            <input
              type="date"
              disabled={refined && saving}
              required
              value={form.formationDate}
              onChange={(e) => setForm({ ...form, formationDate: e.target.value,
                ...(refined && { chairpersonId: "", secretaryId: "", memberId: "" }),
              })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Chairperson</span>
            {memberPicker("chairpersonId", "Select chairperson")}
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Secretary</span>
            {memberPicker("secretaryId", "Select secretary")}
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Member</span>
            {memberPicker("memberId", "Select member")}
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Conflict of interest review notes (optional)</span>
          <textarea
            maxLength={refined ? 1000 : undefined}
            rows={refined ? 2 : undefined}
            disabled={refined && saving}
            value={form.conflictNotes}
            onChange={(e) => setForm({ ...form, conflictNotes: e.target.value })}
            placeholder="Leave blank if no conflict was found"
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
          />
        </label>
        {refined && members && members.length < 3 && <p role="status" className="text-sm text-foreground-muted">At least three eligible Lupon members are required.</p>}
        <button type="submit" disabled={saving || (refined && !ready)}
          className={refined ? "admin-button admin-button-primary justify-self-end" : "bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium self-start px-4"}>
          {refined ? (saving ? "Saving…" : "Save Formation") : "Save formation"}
        </button>
      </form>
      )}

      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      {refined ? <section className={`admin-panel ${styles.scheduleHistory} ${member ? styles.memberHistory : ""}`} aria-labelledby="formation-history-heading">
        <header>
          <h3 id="formation-history-heading" className={styles.workflowHeading}>Formation History</h3>
          {!loading && !historyError && <span className={styles.scheduleCount}>{formations.length} {formations.length === 1 ? "record" : "records"}</span>}
        </header>
        {loading ? <p className={styles.scheduleMessage} role="status">Loading formations…</p>
          : historyError ? <div className={styles.scheduleMessage}>
            <p className="text-danger" role="alert">Could not load formation history. {historyError}</p>
            <button type="button" className="admin-button admin-button-secondary" onClick={load}>Retry</button>
          </div>
          : formations.length ? historyTable : <div className={styles.scheduleEmpty}>
            <span aria-hidden="true"><Icon name="users" /></span>
            <div><h4>No formations recorded</h4><p>Recorded Pangkat panels for this case will appear here.</p></div>
          </div>}
      </section> : <>
        {historyError && <p role="alert" className="text-danger text-sm">{historyError}</p>}
        {loading ? <p className="text-foreground-muted">Loading…</p>
          : <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">{historyTable}</div>}
      </>}
    </div>
  );
}
