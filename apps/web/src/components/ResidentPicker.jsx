"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import Icon from "./Icon";
import styles from "./ResidentPicker.module.css";

const VALID_ID_TYPES = ["Voter's ID", "Barangay ID", "National ID (PhilSys)", "Driver's License", "Passport", "UMID", "Postal ID", "Senior Citizen ID", "PWD ID", "Other"];

function Field({ label, required, wide, children }) {
  return (
    <label className={`${styles.field} ${wide ? styles.wide : ""}`}>
      <span>{label}{required && <span aria-hidden="true" className="text-danger"> *</span>}</span>
      {children}
    </label>
  );
}

export default function ResidentPicker({ role, value, onChange, required, formId, disabled, onBusyChange }) {
  const id = useId();
  const [residents, setResidents] = useState([]);
  const [loadingResidents, setLoadingResidents] = useState(true);
  const [lookupError, setLookupError] = useState(false);
  const [mode, setMode] = useState("existing");
  const [form, setForm] = useState({ fullName: "", email: "", phoneNumber: "", address: "", idType: "", idNumber: "" });
  const [creating, setCreating] = useState(false);
  const [credentials, setCredentials] = useState(null);
  const [error, setError] = useState("");
  const createInFlight = useRef(false);
  const party = role === "respondent" ? "Respondent" : "Complainant";
  const locked = disabled || creating;

  function loadResidents() {
    setLoadingResidents(true);
    setLookupError(false);
    apiFetch("/users/lookup").then((accounts) => setResidents(accounts.filter((account) => account.role === role)))
      .catch(() => setLookupError(true)).finally(() => setLoadingResidents(false));
  }

  useEffect(() => {
    if (mode === "existing") loadResidents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, role]);

  function switchMode(next) {
    if (next === mode || createInFlight.current) return;
    setMode(next);
    setCredentials(null);
    setError("");
    onChange("");
  }

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  async function handleCreate(event) {
    event.preventDefault();
    if (createInFlight.current || disabled || !form.fullName.trim()) return;
    createInFlight.current = true;
    setError("");
    setCreating(true);
    onBusyChange?.(true);
    try {
      const created = await apiFetch("/users", {
        method: "POST",
        body: JSON.stringify({
          fullName: form.fullName.trim(),
          email: form.email.trim() || undefined,
          phoneNumber: form.phoneNumber.trim() || undefined,
          address: form.address.trim() || undefined,
          idType: form.idType || undefined,
          idNumber: form.idNumber.trim() || undefined,
          role,
        }),
      });
      onChange(created.id);
      setCredentials({ name: created.full_name || form.fullName.trim(), email: created.email, tempPassword: created.tempPassword });
    } catch (err) {
      setError(err.message);
    } finally {
      createInFlight.current = false;
      setCreating(false);
      onBusyChange?.(false);
    }
  }

  return (
    <div>
      <div role="group" aria-label={`${party} resident type`} className={styles.modes}>
        {[["existing", "Existing Resident", "user-check"], ["new", "New Resident", "user-plus"]].map(([key, label, icon]) => (
          <button
            key={key} type="button" aria-pressed={mode === key} aria-controls={`${id}-details`} disabled={locked}
            onClick={() => switchMode(key)}
            className={`admin-button ${styles.button} ${mode === key ? `admin-button-primary ${styles.primary}` : "admin-button-secondary"}`}
          >
            <Icon name={icon} /> {label}
          </button>
        ))}
      </div>
      <div id={`${id}-details`} className={styles.details}>
        {mode === "existing" && (
          <>
            <Field label={`Select ${role}`} required={required}>
              <select form={formId} disabled={locked || loadingResidents || lookupError} required={required}
                value={value} onChange={(event) => onChange(event.target.value)}>
                <option value="">{loadingResidents ? "Loading residents..." : "Select a registered resident"}</option>
                {residents.map((resident) => <option key={resident.id} value={resident.id}>{resident.full_name}</option>)}
              </select>
            </Field>
            {lookupError ? <div className={styles.lookupError}>
              <p role="alert">Could not load registered residents.</p>
              <button type="button" className="admin-button admin-button-secondary" onClick={loadResidents} disabled={locked}>Retry residents</button>
            </div> : <p className={styles.hint}><Icon name="info" className="mt-0.5 size-4 shrink-0 text-primary" />
              <span>The selected resident's existing account will be linked to the case.</span>
            </p>}
          </>
        )}

        {mode === "new" && !credentials && (
          <form onSubmit={handleCreate} className={styles.residentForm} aria-label={`Register ${party} Account`} aria-busy={creating}>
            <Field label={`Full Name of ${party}`} required wide>
              <input required disabled={locked} placeholder="Enter full name" value={form.fullName} onChange={(event) => update("fullName", event.target.value)} />
            </Field>
            <Field label="Email (optional)">
              <input type="email" disabled={locked} placeholder="Enter email address" value={form.email} onChange={(event) => update("email", event.target.value)} />
            </Field>
            <Field label="Phone Number (optional)">
              <input type="tel" disabled={locked} placeholder="Enter phone number" value={form.phoneNumber} onChange={(event) => update("phoneNumber", event.target.value)} />
            </Field>
            <Field label="Complete Address (optional)" wide>
              <input disabled={locked} placeholder="Enter complete address" value={form.address} onChange={(event) => update("address", event.target.value)} />
            </Field>
            <Field label="Valid ID Type (optional)">
              <select disabled={locked} value={form.idType} onChange={(event) => update("idType", event.target.value)}>
                <option value="">Select ID type</option>
                {VALID_ID_TYPES.map((type) => <option key={type}>{type}</option>)}
              </select>
            </Field>
            <Field label="ID Number (optional)">
              <input disabled={locked} placeholder="Enter ID number" value={form.idNumber} onChange={(event) => update("idNumber", event.target.value)} />
            </Field>
            {error && <p role="alert" className={`${styles.wide} text-sm text-danger`}>{error}</p>}
            <button type="submit" disabled={locked || !form.fullName.trim()} className={`admin-button admin-button-primary ${styles.button} ${styles.primary} ${styles.wide}`}>
              <Icon name={creating ? "refresh-cw" : "user-plus"} className={creating ? "motion-safe:animate-spin" : undefined} />
              {creating ? "Registering…" : `Register ${party} Account`}
            </button>
          </form>
        )}

        {credentials && (
          <div role="status" className={styles.credentials}>
            <p className="font-semibold text-accent">{credentials.name} is linked as {party.toLowerCase()}.</p>
            <p className="text-sm">This account stays registered if the case is canceled.</p>
            <p className="text-xs text-foreground-muted">Share these sign-in details privately with the resident.</p>
            <p className="font-mono text-xs">Login ID: {credentials.email}</p>
            <p className="font-mono text-sm font-semibold text-primary">Temp password: {credentials.tempPassword}</p>
          </div>
        )}
      </div>
    </div>
  );
}
