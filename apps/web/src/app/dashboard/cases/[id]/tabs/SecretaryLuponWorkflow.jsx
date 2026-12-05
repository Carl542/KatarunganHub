"use client";

import { useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { LUPON_DISPLAY_STEPS, LUPON_STAGES } from "@/lib/workflowDisplay";
import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

function stepState(step, stage, logs) {
  if (step.stages.includes(stage)) return "Current";
  if (logs.some(({ previous_stage, next_stage }) => step.stages.includes(previous_stage) && next_stage && previous_stage !== next_stage)) {
    return "Completed";
  }
  const indexes = step.stages.map((item) => LUPON_STAGES.indexOf(item));
  if (logs.some(({ previous_stage, next_stage }) =>
    LUPON_STAGES.indexOf(previous_stage) >= 0 && LUPON_STAGES.indexOf(previous_stage) < Math.min(...indexes)
      && LUPON_STAGES.indexOf(next_stage) > Math.max(...indexes))) return "Not applicable";
  return LUPON_STAGES.indexOf(stage) > Math.max(...indexes) ? "Not recorded" : "Pending";
}

export default function SecretaryLuponWorkflow({ caseData, onUpdated }) {
  const workflow = caseData.secretaryWorkflow;
  const stage = workflow?.stage || caseData.workflow_stage;
  const logs = [...(caseData.status_logs || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const entered = logs.find(({ previous_stage, next_stage }) => next_stage === stage && previous_stage !== next_stage);
  const intake = stage === LUPON_STAGES[0];
  const choices = workflow?.outcomes || [];
  const [outcome, setOutcome] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const nextStage = choices.find((choice) => choice.outcome === outcome)?.nextStage;

  async function record(event) {
    event.preventDefault();
    if (inFlight.current || !nextStage || !window.confirm(`Record “${outcome}” for this case?`)) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      const result = await apiFetch(`/complaints/${caseData.id}/workflow`, {
        method: "PATCH", body: JSON.stringify({ outcome, notes, expectedStage: stage }),
      });
      setOutcome("");
      setNotes("");
      onUpdated(result.historyRecorded === false ? "The stage changed, but the history entry could not be recorded." : "");
    } catch (failure) {
      setError(failure.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return <div className={styles.stack}>
    <section className={`admin-panel ${styles.card} ${styles.stepper}`}>
      <h2 className="font-display text-lg font-semibold">Case Workflow</h2>
      <ol className={styles.steps}>
        {LUPON_DISPLAY_STEPS.map((step, index) => {
          const state = stepState(step, stage, logs);
          return <li key={step.label} data-state={state} aria-current={state === "Current" ? "step" : undefined}>
            <span className={styles.stepNumber}>{index + 1}</span>
            <div><strong>{step.label}</strong><span className={styles.stepState}>{state}</span></div>
          </li>;
        })}
      </ol>
    </section>

    <div className={styles.metadataGrid}>
      <section className={`admin-panel ${styles.card}`}>
        <h2 className="font-display text-lg font-semibold">Current Stage</h2>
        <dl className={styles.fields}>
          <div><dt>Stage</dt><dd>{stage || "Not recorded"}</dd></div>
          <div><dt>Recorded at (Asia/Manila)</dt><dd>{manilaDateTime(entered?.created_at || (intake ? caseData.filed_at : null))}</dd></div>
          <div><dt>Recorded by</dt><dd>{entered?.actor?.full_name || (intake ? caseData.creator?.full_name : null) || "Not recorded"}</dd></div>
        </dl>
      </section>
      <section className={`admin-panel ${styles.card}`}>
        <h2 className="font-display text-lg font-semibold">Record Workflow Transition</h2>
        {choices.length ? <form onSubmit={record} className={styles.stack}>
          <label>Outcome<select required value={outcome} disabled={saving} onChange={(event) => setOutcome(event.target.value)}>
            <option value="">Select outcome</option>
            {choices.map(({ outcome: label }) => <option key={label}>{label}</option>)}
          </select></label>
          <div><strong>Next Stage</strong><p>{nextStage || "Select an outcome first."}</p></div>
          <label>Transition notes<textarea maxLength={4000} rows={3} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} /></label>
          {error && <p role="alert" className="text-danger">{error}</p>}
          <button disabled={!nextStage || saving} className="admin-button admin-button-primary justify-self-start" type="submit">{saving ? "Recording…" : "Record Transition"}</button>
        </form> : <p className="mt-2 text-foreground-muted">No transitions are available for this case.</p>}
      </section>
    </div>

    <section className={`admin-panel ${styles.card}`}>
      <h2 className="font-display text-lg font-semibold">Transition History</h2>
      {logs.length ? <ul className={styles.history}>
        {logs.map((log, index) => <li key={`${log.created_at}-${index}`}>
          <strong>{log.outcome || "Outcome not recorded"}</strong>
          {log.next_stage && <span> · {log.next_stage}</span>}
          <p>{manilaDateTime(log.created_at)} · {log.actor?.full_name || "Actor not recorded"}</p>
          {log.notes && <p className={styles.narrative}>{log.notes}</p>}
        </li>)}
      </ul> : <p className="mt-2 text-foreground-muted">No transitions recorded.</p>}
    </section>
  </div>;
}
