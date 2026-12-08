"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import Icon from "@/components/Icon";
import AdminLuponProfiles from "./AdminLuponProfiles";
import LuponDirectory from "./LuponDirectory";
import OfficialPicker from "./OfficialPicker";
import PunongLuponProfiles from "./PunongLuponProfiles";

const EMPTY_FORM = {
  profileId: "",
  term: "",
  contact: "",
  availability: "",
  skill: "",
  conflictNotes: "",
};

function initialsFor(fullName) {
  return (fullName || "")
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function LuponMembersPage() {
  const profile = useCurrentProfile();
  const isAdmin = profile?.role === "admin";
  const isPunong = profile?.role === "punong";
  const canManage = ["admin", "punong"].includes(profile?.role);

  const [profiles, setProfiles] = useState([]);
  const [eligible, setEligible] = useState([]);
  const [pickerLoading, setPickerLoading] = useState(true);
  const [pickerError, setPickerError] = useState("");
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [removeError, setRemoveError] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState(null);
  const pickerRequest = useRef(0);

  const loadEligible = useCallback(async () => {
    const request = ++pickerRequest.current;
    setPickerLoading(true);
    setPickerError("");
    try {
      const officials = await apiFetch("/lupon-profiles/eligible-officials");
      if (!Array.isArray(officials)) throw new Error("The API returned an invalid officials list.");
      if (request === pickerRequest.current) setEligible(officials);
    } catch (err) {
      if (request === pickerRequest.current) {
        setEligible([]);
        setPickerError(err.status === 404
          ? "The current API does not provide the eligible officials endpoint."
          : err.message || "Could not load eligible officials.");
      }
    } finally {
      if (request === pickerRequest.current) setPickerLoading(false);
    }
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError("");
    apiFetch("/lupon-profiles")
      .then(setProfiles)
      .catch((err) => setLoadError(err.message))
      .finally(() => setLoading(false));
    if (canManage) loadEligible();
  }, [canManage, loadEligible]);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(p) {
    setEditingId(p.id);
    setForm({
      profileId: p.profile_id,
      term: p.term || "",
      contact: p.contact || "",
      availability: p.availability || "",
      skill: p.skill || "",
      conflictNotes: p.conflict_notes || "",
    });
    setError("");
    if (!isAdmin) setLoadError("");
  }

  function clearForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setError("");
    if (!isAdmin) setLoadError("");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!editingId && !canRegister) return;
    setError("");
    setSubmitting(true);
    try {
      const { profileId, ...details } = form;
      if (editingId) {
        if (!editingProfile) throw new Error("Lupon profile not found.");
        const original = {
          term: editingProfile.term,
          contact: editingProfile.contact,
          availability: editingProfile.availability,
          skill: editingProfile.skill,
          conflictNotes: editingProfile.conflict_notes,
        };
        const changes = Object.fromEntries(Object.entries(details)
          .filter(([key, value]) => value.trim() !== (original[key] || "").trim()));
        if (Object.keys(changes).length) {
          await apiFetch(`/lupon-profiles/${editingId}`, { method: "PATCH", body: JSON.stringify(changes) });
        }
      } else {
        await apiFetch("/lupon-profiles", { method: "POST", body: JSON.stringify({ profileId, ...details }) });
      }
      clearForm();
      load();
      return true;
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(id) {
    const name = profiles.find((record) => record.id === id)?.profile?.full_name;
    if (!confirm(`Remove the Lupon profile for ${name || "this official"}? Their user account and case assignments will be kept.`)) return;
    if (isAdmin || isPunong) setRemoveError("");
    setRemovingId(id);
    try {
      await apiFetch(`/lupon-profiles/${id}`, { method: "DELETE" });
      if (editingId === id) clearForm();
      load();
    } catch (err) {
      if (isAdmin || isPunong) setRemoveError(err.message);
      else setError(err.message);
    } finally {
      setRemovingId(null);
    }
  }

  const editingProfile = profiles.find((record) => record.id === editingId);
  const canRegister = !pickerLoading && !pickerError && eligible.some((official) => official.id === form.profileId);
  const picker = {
    officials: pickerLoading || pickerError ? [] : eligible,
    value: editingId || canRegister ? form.profileId : "",
    onChange: (profileId) => setForm((previous) => ({ ...previous, profileId })),
    editingName: editingId ? editingProfile?.profile?.full_name || "Unlinked account" : undefined,
    loading: !editingId && pickerLoading,
    error: !editingId && pickerError,
    onRetry: loadEligible,
  };
  const search = query.trim().toLowerCase();
  const filtered = profiles.filter((record) => {
    const terms = [record.profile?.full_name, "Lupon Member"];
    if (profile?.role !== "secretary") terms.push(record.position);
    return terms.some((value) => value?.toLowerCase().includes(search));
  });

  if (profile?.role === "secretary") {
    return (
      <LuponDirectory officials={filtered} total={profiles.length} query={query} onQueryChange={setQuery}
        loading={loading} error={loadError} onRetry={load} initialsFor={initialsFor} />
    );
  }

  if (isAdmin) {
    return (
      <AdminLuponProfiles
        form={form}
        setForm={setForm}
        picker={picker}
        canRegister={canRegister}
        editingId={editingId}
        formError={error}
        submitting={submitting}
        onSubmit={handleSubmit}
        onClear={clearForm}
        total={profiles.length}
        officials={filtered}
        query={query}
        onQueryChange={setQuery}
        loading={loading}
        loadError={loadError}
        removeError={removeError}
        onRetry={load}
        onEdit={startEdit}
        onRemove={handleRemove}
        removingId={removingId}
      />
    );
  }

  if (isPunong) {
    return <PunongLuponProfiles profiles={profiles} loading={loading} loadError={loadError} onRetry={load}
      form={form} setForm={setForm} picker={picker} canRegister={canRegister} formError={error}
      submitting={submitting} onSubmit={handleSubmit} onClear={clearForm} onEdit={startEdit}
      onRemove={handleRemove} removeError={removeError} removingId={removingId} />;
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold">Lupon Profiles</h1>
          <p className="text-sm text-foreground-muted mt-1">Manage standing Lupon membership records.</p>
        </div>
        {profiles.length > 0 && (
          <div className="relative w-full sm:w-64">
            <Icon
              name="search"
              className="w-4 h-4 text-foreground-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              placeholder="Search by name or position…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="border border-border rounded-sm pl-9 pr-3 py-2 min-h-11 bg-white w-full focus-visible:outline-3 focus-visible:outline-primary"
            />
          </div>
        )}
      </div>

      <div className={`grid grid-cols-1 ${canManage ? "lg:grid-cols-[5fr_7fr]" : ""} gap-4 items-start`}>
        {canManage && (
          <div className="bg-white/90 rounded-sm border border-border p-5">
            <h2 className="font-display text-lg font-semibold">{editingId ? "Edit Lupon Profile" : "Register Lupon Profile"}</h2>
            <p className="text-sm text-foreground-muted mt-1 mb-4">
              Assign an existing barangay official and record their service details.
            </p>
            <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <OfficialPicker {...picker} className="sm:col-span-2" labelClassName="flex flex-col gap-1" />
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Membership</span>
                <input value="Lupon Member" readOnly
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Term</span>
                <input
                  value={form.term}
                  onChange={(e) => setForm({ ...form, term: e.target.value })}
                  placeholder="2025-2027"
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Contact</span>
                <input
                  value={form.contact}
                  onChange={(e) => setForm({ ...form, contact: e.target.value })}
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Availability</span>
                <input
                  value={form.availability}
                  onChange={(e) => setForm({ ...form, availability: e.target.value })}
                  placeholder="Weekday mornings"
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Specialization</span>
                <input
                  value={form.skill}
                  onChange={(e) => setForm({ ...form, skill: e.target.value })}
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              <label className="sm:col-span-2 flex flex-col gap-1">
                <span className="text-xs font-medium tracking-wide uppercase text-foreground-muted">Conflict notes</span>
                <textarea
                  value={form.conflictNotes}
                  onChange={(e) => setForm({ ...form, conflictNotes: e.target.value })}
                  placeholder="Add any declared conflicts of interest…"
                  className="border border-border rounded-sm px-3 py-2 min-h-11 bg-white focus-visible:outline-3 focus-visible:outline-primary"
                />
              </label>
              {(error || loadError) && <p className="text-danger text-sm sm:col-span-2">{error || loadError}</p>}
              <div className="sm:col-span-2 flex gap-3">
                <button
                  type="button"
                  onClick={clearForm}
                  className="flex-1 border border-border rounded-sm hover:bg-muted transition-colors min-h-11 py-2 font-medium"
                >
                  Clear
                </button>
                <button
                  type="submit"
                  disabled={submitting || (!editingId && !canRegister)}
                  className="flex-1 bg-primary text-white rounded-sm hover:bg-primary/90 transition-colors min-h-11 py-2 font-medium disabled:opacity-60"
                >
                  {submitting ? "Saving…" : editingId ? "Update Lupon Profile" : "Add Lupon Profile"}
                </button>
              </div>
            </form>
          </div>
        )}

        <div className="bg-white/90 rounded-sm border border-border">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="font-display text-lg font-semibold flex items-center gap-2">
              Registered Officials
              <span className="stamp text-primary">
                {profiles.length} official{profiles.length === 1 ? "" : "s"}
              </span>
            </h2>
          </div>

          {loading && <p className="text-foreground-muted px-5 py-4">Loading…</p>}
          {!loading && profiles.length > 0 && filtered.length === 0 && (
            <p className="text-foreground-muted px-5 py-4">No officials match &ldquo;{query}&rdquo;.</p>
          )}
          {!loading && profiles.length === 0 && <p className="text-foreground-muted px-5 py-4">No officials registered yet.</p>}

          {filtered.length > 0 && (
            <div className="p-4 flex flex-col gap-3">
              {filtered.map((p) => {
                const status = p.membershipStatus || "Status unavailable";
                return (
                  <div key={p.id} className="border border-border rounded-sm p-4">
                    <div className="flex items-center gap-3 mb-3">
                      <div
                        className="w-10 h-10 rounded-full bg-primary-light text-primary font-display font-semibold flex items-center justify-center text-sm shrink-0"
                        aria-hidden="true"
                      >
                        {initialsFor(p.profile?.full_name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-medium truncate">{p.profile?.full_name || "Unassigned"}</p>
                          <span className={`stamp ${status === "Active" ? "text-accent" : "text-foreground-muted"}`}>
                            {status}
                          </span>
                        </div>
                        <span className="stamp text-primary mt-1 inline-block">Lupon Member</span>
                        {p.position && p.position !== "Lupon Member" && <p className="text-xs text-foreground-muted">Previous entry: {p.position}</p>}
                      </div>
                    </div>
                    <dl className="text-sm space-y-1">
                      <div className="flex justify-between gap-2 py-1 border-t border-border">
                        <dt className="text-foreground-muted">Term</dt>
                        <dd className="text-right">{p.term || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2 py-1 border-t border-border">
                        <dt className="text-foreground-muted">Contact</dt>
                        <dd className="ref-number text-right">{p.contact || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2 py-1 border-t border-border">
                        <dt className="text-foreground-muted">Availability</dt>
                        <dd className="text-right">{p.availability || "—"}</dd>
                      </div>
                      <div className="flex justify-between gap-2 py-1 border-t border-border">
                        <dt className="text-foreground-muted">Skill</dt>
                        <dd className="text-right">{p.skill || "—"}</dd>
                      </div>
                    </dl>
                    <p className="text-xs text-foreground-muted mt-2 pt-2 border-t border-border">
                      Conflict: {p.conflict_notes || "None declared"}
                    </p>

                    {canManage && (
                      <div className="flex gap-2 mt-3 pt-3 border-t border-border">
                        <button
                          onClick={() => startEdit(p)}
                          className="flex-1 flex items-center justify-center gap-1.5 border border-primary text-primary rounded-sm px-3 min-h-9 text-xs font-medium hover:bg-primary hover:text-white transition-colors"
                        >
                          <Icon name="edit" className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          onClick={() => handleRemove(p.id)}
                          disabled={removingId === p.id}
                          className="flex-1 flex items-center justify-center gap-1.5 border border-danger text-danger rounded-sm px-3 min-h-9 text-xs font-medium hover:bg-danger hover:text-white transition-colors disabled:opacity-60"
                        >
                          <Icon name="trash" className="w-3.5 h-3.5" />
                          {removingId === p.id ? "Removing…" : "Remove"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
