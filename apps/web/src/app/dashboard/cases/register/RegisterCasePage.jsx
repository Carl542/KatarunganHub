"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import ResidentPicker from "@/components/ResidentPicker";
import styles from "./RegisterCase.module.css";

const FORM_ID = "official-case-registration";
const CASES_URL = "/dashboard/cases";
const CLASSIFICATION_HELP = {
  Lupon: "Starts at Official complaint encoded. Jurisdiction review follows in the Lupon workflow.",
  "Non-Lupon": "Starts at Received for office assignment, action, or referral.",
  "Pending classification": "Saved without a workflow stage. Classification is required before recording workflow transitions.",
};

function Card({ id, icon, title, children }) {
  return (
    <section className={`admin-panel ${styles.card}`} aria-labelledby={id}>
      <h2 id={id} className={styles.sectionHeading}>
        <span className={styles.sectionIcon}><Icon name={icon} className="size-4" /></span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({ label, required, wide, children }) {
  return (
    <label className={`${styles.field} ${wide ? styles.wide : ""}`}>
      <span>{label}{required && <span aria-hidden="true" className="text-danger"> *</span>}</span>
      {children}
    </label>
  );
}

function Note({ children }) {
  return <p className={styles.note}><Icon name="info" className="mt-0.5 size-4 shrink-0 text-primary" /><span>{children}</span></p>;
}

export default function RegisterCasePage() {
  const [form, setForm] = useState({
    title: "", complainantId: "", respondentId: "", type: "Lupon",
    categoryId: "", priorityId: "", narrative: "", relief: "",
  });
  const [incidentDate, setIncidentDate] = useState("");
  const [incidentPlace, setIncidentPlace] = useState("");
  const [referenceData, setReferenceData] = useState({ categories: [], priorities: [] });
  const [referenceLoading, setReferenceLoading] = useState(true);
  const [referenceError, setReferenceError] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [creatingComplainant, setCreatingComplainant] = useState(false);
  const [creatingRespondent, setCreatingRespondent] = useState(false);
  const submitting = useRef(false);
  const creatingResident = creatingComplainant || creatingRespondent;

  function loadReferenceData() {
    setReferenceLoading(true);
    setReferenceError(false);
    apiFetch("/reference-data").then(setReferenceData).catch(() => setReferenceError(true))
      .finally(() => setReferenceLoading(false));
  }

  useEffect(loadReferenceData, []);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting.current || creatingResident) return;
    setError("");
    if (!form.complainantId) {
      setError("Select an existing complainant or register their account before saving the case.");
      return;
    }
    if (form.respondentId && form.respondentId === form.complainantId) {
      setError("Choose different residents for the complainant and respondent.");
      return;
    }
    if (!form.title.trim() || form.narrative.trim().length < 20) {
      setError("Enter a case title and a narrative of at least 20 characters.");
      return;
    }
    submitting.current = true;
    setLoading(true);
    try {
      // The complaints API stores incident details in the narrative.
      const incident = [
        incidentDate && `Date of incident: ${incidentDate}`,
        incidentPlace.trim() && `Place of incident: ${incidentPlace.trim()}`,
      ].filter(Boolean);
      const narrative = incident.length ? [form.narrative, incident.join("\n")].join("\n\n") : form.narrative;
      const created = await apiFetch("/complaints", {
        method: "POST",
        body: JSON.stringify({ ...form, narrative }),
      });
      setResult(created);
    } catch (err) {
      setError(err.message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.heading}>
        <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-light text-primary">
          <Icon name="file-text" className="size-6" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Official Case Registration</h1>
          <p className="mt-1 text-sm text-foreground-muted">Only complaints officially received at the barangay may be encoded in this system.</p>
        </div>
      </header>

      {result ? (
        <section className={`admin-panel ${styles.card}`} role="status">
          <p className="flex items-center gap-2 font-semibold text-accent"><Icon name="check-circle" className="size-5" /> Case saved</p>
          <p className="mt-2 text-sm text-foreground-muted">Reference number</p>
          <p className="ref-number text-2xl font-semibold text-primary">{result.reference_number}</p>
          <Link href={CASES_URL} className={`admin-button admin-button-secondary mt-4 ${styles.button}`}>Back to Cases</Link>
        </section>
      ) : (
        <>
          <Card id="case-information" icon="file-text" title="Case Information">
            <div className={styles.caseFields}>
              <Field label="Case Title" required wide>
                <input form={FORM_ID} className={styles.control} disabled={loading} required placeholder="Enter a clear, concise case title" value={form.title} onChange={(event) => update("title", event.target.value)} />
              </Field>
              <Field label="Case Type" required>
                <select form={FORM_ID} className={styles.control} disabled={loading} required aria-describedby="case-type-guide" value={form.type} onChange={(event) => update("type", event.target.value)}>
                  {Object.keys(CLASSIFICATION_HELP).map((type) => <option key={type}>{type}</option>)}
                </select>
              </Field>
              <Field label="Category">
                <select form={FORM_ID} className={styles.control} disabled={loading || referenceLoading || referenceError} value={form.categoryId} onChange={(event) => update("categoryId", event.target.value)}>
                  <option value="">Uncategorized</option>
                  {referenceData.categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                </select>
              </Field>
              <Field label="Priority">
                <select form={FORM_ID} className={styles.control} disabled={loading || referenceLoading || referenceError} value={form.priorityId} onChange={(event) => update("priorityId", event.target.value)}>
                  <option value="">Unset</option>
                  {referenceData.priorities.map((priority) => <option key={priority.id} value={priority.id}>{priority.name}</option>)}
                </select>
              </Field>
            </div>
            <p id="case-type-guide" className={styles.helper} aria-live="polite">{CLASSIFICATION_HELP[form.type]}</p>
            {referenceLoading && <p role="status" className={styles.helper}>Loading categories and priorities...</p>}
            {referenceError && <div className={styles.helper}>
              <p role="status">Category and priority options could not be loaded. You can leave both unset.</p>
              <button type="button" className="admin-button admin-button-secondary mt-2" onClick={loadReferenceData}>Retry options</button>
            </div>}
          </Card>

          <div className={styles.parties}>
            <Card id="complainant" icon="users" title="Complainant">
              <ResidentPicker required role="complainant" formId={FORM_ID} value={form.complainantId} disabled={loading} onChange={(value) => update("complainantId", value)} onBusyChange={setCreatingComplainant} />
            </Card>
            <Card id="respondent" icon="users" title="Respondent">
              <ResidentPicker role="respondent" formId={FORM_ID} value={form.respondentId} disabled={loading} onChange={(value) => update("respondentId", value)} onBusyChange={setCreatingRespondent} />
            </Card>
          </div>

          <Card id="incident-details" icon="clipboard-list" title="Incident Details">
            <div className={styles.incidentFields}>
              <Field label="Narrative of Complaint" required>
                <textarea form={FORM_ID} className={styles.control} rows={5} disabled={loading} required minLength={20} placeholder="Describe the incident and its relevant details." value={form.narrative} onChange={(event) => update("narrative", event.target.value)} />
              </Field>
              <div className="grid gap-3">
                <Field label="Date of Incident (optional)">
                  <input form={FORM_ID} className={styles.control} type="date" disabled={loading} value={incidentDate} onChange={(event) => setIncidentDate(event.target.value)} />
                </Field>
                <Field label="Place of Incident (optional)">
                  <input form={FORM_ID} className={styles.control} disabled={loading} placeholder="Enter the location of the incident" value={incidentPlace} onChange={(event) => setIncidentPlace(event.target.value)} />
                </Field>
                <p className="text-xs text-foreground-muted">Date and place are saved with the case narrative.</p>
              </div>
            </div>
            <div className={styles.relief}>
              <Field label="Relief Requested (optional)">
                <textarea form={FORM_ID} className={styles.control} rows={2} disabled={loading}
                  placeholder="Describe the outcome or remedy the complainant is requesting." value={form.relief}
                  onChange={(event) => update("relief", event.target.value)} />
              </Field>
            </div>
          </Card>

          <form id={FORM_ID} onSubmit={handleSubmit} className={styles.footer} aria-busy={loading}>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <div className={styles.footerRow}>
              <Note>Fields marked with <span className="font-semibold text-danger">*</span> are required.</Note>
              <div className={styles.actions}>
                <Link href={CASES_URL} aria-disabled={loading || creatingResident || undefined}
                  onClick={(event) => { if (loading || creatingResident) event.preventDefault(); }}
                  className={`admin-button admin-button-secondary ${styles.button}`}>Cancel</Link>
                <button type="submit" disabled={loading || creatingResident} className={`admin-button admin-button-primary ${styles.button} ${styles.primary}`}>
                  <Icon name={loading ? "refresh-cw" : "send"} className={loading ? "motion-safe:animate-spin" : undefined} />
                  {loading ? "Registering…" : "Register Case"}
                </button>
              </div>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
