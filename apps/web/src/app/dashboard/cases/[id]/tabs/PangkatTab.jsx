"use client";

import { useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import UserPicker from "@/components/UserPicker";
import { useCurrentProfile } from "@/lib/useCurrentProfile";

const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
// Mirrors backend/src/routes/pangkat.js requireRole("punong", "secretary") —
// only these two roles may create a Pangkat Formation record.
const CAN_MANAGE_ROLES = ["punong", "secretary"];

export default function PangkatTab({ caseId, caseData, refined = false }) {
  const profile = useCurrentProfile();
  const canManage = CAN_MANAGE_ROLES.includes(profile?.role)
    && (!refined || (caseData.workflow_stage === "Pangkat formation" && caseData.status !== "Closed"));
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
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    apiFetch(`/complaints/${caseId}/pangkat`)
      .then(setFormations)
      .catch((err) => setError(err.message))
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

  function memberPicker(key, label) {
    const update = (value) => setForm({ ...form, [key]: value });
    return refined ? <select required value={form[key]} onChange={(event) => update(event.target.value)}
      className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white">
      <option value="">{label}</option>
      {(members || []).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select> : <UserPicker required roles={STAFF_ROLES} value={form[key]} onChange={update} placeholder={label} />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (inFlight.current) return;
    if (refined && new Set([form.chairpersonId, form.secretaryId, form.memberId]).size !== 3) {
      setError("Select three different Lupon members.");
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await apiFetch(`/complaints/${caseId}/pangkat`, { method: "POST", body: JSON.stringify(form) });
      setForm({ formationDate: "", chairpersonId: "", secretaryId: "", memberId: "", conflictNotes: "" });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {refined && !canManage && <p role="status">Pangkat formation is unavailable at the current stage. Formation history is read-only.</p>}
      {refined && canManage && members && members.length < 3 && <p role="status">At least three eligible Lupon members are required.</p>}
      {canManage && (
      <form onSubmit={handleSubmit} className="bg-white/90 rounded-sm border border-border p-5 flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Pangkat Formation</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Formation date</span>
            <input
              type="date"
              required
              value={form.formationDate}
              onChange={(e) => setForm({ ...form, formationDate: e.target.value,
                ...(refined && { chairpersonId: "", secretaryId: "", memberId: "" }),
              })}
              className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Chairperson</span>
            {memberPicker("chairpersonId", "Select chairperson")}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Secretary</span>
            {memberPicker("secretaryId", "Select secretary")}
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Member</span>
            {memberPicker("memberId", "Select member")}
          </label>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Conflict of interest review notes (optional)</span>
          <textarea
            maxLength={refined ? 1000 : undefined}
            value={form.conflictNotes}
            onChange={(e) => setForm({ ...form, conflictNotes: e.target.value })}
            placeholder="Leave blank if no conflict was found"
            className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
          />
        </label>
        <button type="submit" disabled={saving || (refined && (members?.length || 0) < 3)} className="bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium self-start px-4">
          Save formation
        </button>
      </form>
      )}

      {error && <p role="alert" className="text-danger text-sm">{error}</p>}
      {loading ? (
        <p className="text-foreground-muted">Loading…</p>
      ) : (
        <div className="bg-white/90 rounded-sm border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-primary-light text-left">
              <tr>
                <th className="px-4 py-2">Date</th>
                <th className="px-4 py-2">Chairperson</th>
                <th className="px-4 py-2">Secretary</th>
                <th className="px-4 py-2">Member</th>
                <th className="px-4 py-2">Acceptance</th>
              </tr>
            </thead>
            <tbody>
              {formations.length === 0 && (
                <tr>
                  <td className="px-4 py-16 text-center text-foreground-muted" colSpan={5}>
                    No Pangkat formation recorded yet.
                  </td>
                </tr>
              )}
              {formations.map((f) => (
                <tr key={f.id} className="border-t">
                  <td className="px-4 py-2">{f.formation_date}</td>
                  <td className="px-4 py-2">{f.chairperson?.full_name || "—"}</td>
                  <td className="px-4 py-2">{f.secretary?.full_name || "—"}</td>
                  <td className="px-4 py-2">{f.member?.full_name || "—"}</td>
                  <td className="px-4 py-2">{refined ? <span data-case-record-status={f.acceptance_status}>{f.acceptance_status || "Not recorded"}</span> : f.acceptance_status}{refined && f.conflict_notes && <p>Conflict notes: {f.conflict_notes}</p>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
