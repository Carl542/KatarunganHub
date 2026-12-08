"use client";

import { useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { NON_LUPON_DISPLAY_STEPS, NON_LUPON_STAGES, normalizeNonLuponHistoryStage } from "@/lib/nonLuponDisplay";
import { LUPON_DISPLAY_STEPS, LUPON_STAGES } from "@/lib/workflowDisplay";
import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

function stepState(step, stage, logs, stages, canShowSkipped) {
  if (step.stages.includes(stage)) return "Current";
  if (logs.some(({ previous_stage, next_stage }) => step.stages.includes(previous_stage) && next_stage && previous_stage !== next_stage)) {
    return "Completed";
  }
  const indexes = step.stages.map((item) => stages.indexOf(item));
  if (canShowSkipped && logs.some(({ previous_stage, next_stage }) =>
    stages.indexOf(previous_stage) >= 0 && stages.indexOf(previous_stage) < Math.min(...indexes)
      && stages.indexOf(next_stage) > Math.max(...indexes))) return "Not applicable";
  return stages.indexOf(stage) > Math.max(...indexes) ? "Not recorded" : "Pending";
}

export default function SecretaryCaseWorkflow({ caseData, stage, onUpdated, member = false, workflow = caseData.secretaryWorkflow }) {
  const nonLupon = caseData.type === "Non-Lupon";
  const stages = nonLupon ? NON_LUPON_STAGES : LUPON_STAGES;
  const displaySteps = nonLupon ? NON_LUPON_DISPLAY_STEPS : LUPON_DISPLAY_STEPS;
  const logs = [...(caseData.status_logs || [])].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const stageHistory = nonLupon ? logs.map((log) => ({
    ...log,
    previous_stage: normalizeNonLuponHistoryStage(log.previous_stage),
    next_stage: normalizeNonLuponHistoryStage(log.next_stage),
  })) : logs;
  const transitions = nonLupon ? stageHistory.filter(({ previous_stage, next_stage }) =>
    stages.includes(next_stage) && previous_stage !== next_stage) : stageHistory;
  const entered = transitions.find(({ previous_stage, next_stage }) => next_stage === stage && previous_stage !== next_stage);
  const intake = stage === stages[0];
  const choices = workflow?.outcomes || [];
  const [outcome, setOutcome] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const nextStage = choices.find((choice) => choice.outcome === outcome)?.nextStage;
  const canSubmit = Boolean(nextStage) && !saving;

  async function record(event) {
    event.preventDefault();
    if (inFlight.current || !canSubmit || !window.confirm(`Record “${outcome}” for this case?`)) return;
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

  return <div className={`${styles.stack} ${styles.workflow}`}>
    <section className={`admin-panel ${styles.card} ${styles.stepper}`}>
      <h2 className={styles.workflowHeading}>Case Workflow</h2>
      {member && !choices.length && <p className={styles.workflowEmpty}>Track the progress of your assigned case</p>}
      <ol className={nonLupon ? `${styles.steps} ${styles.nonLuponSteps}` : styles.steps}>
        {displaySteps.map((step, index) => {
          const state = stepState(step, stage, transitions, stages, !nonLupon || stage === "Closed");
          return <li key={step.label} data-state={state} aria-current={state === "Current" ? "step" : undefined}>
            <span className={styles.stepNumber}>{index + 1}</span>
            <div><strong>{step.label}</strong><span className={styles.stepState}>{state}</span></div>
          </li>;
        })}
      </ol>
    </section>

    <div className={styles.workflowColumns} data-read-only={member && !choices.length ? "true" : undefined}>
      <div className={styles.workflowContext}>
        <section className={`admin-panel ${styles.card}`} aria-labelledby="workflow-stage-heading">
          <h2 id="workflow-stage-heading" className={styles.workflowHeading}>Current Stage</h2>
          <dl className={styles.workflowFields}>
            <div><dt>Stage</dt><dd>{stage || "Not recorded"}</dd></div>
            <div><dt>Recorded at (Asia/Manila)</dt><dd>{manilaDateTime(entered?.created_at || (intake ? caseData.filed_at : null))}</dd></div>
            <div><dt>Recorded by</dt><dd>{entered?.actor?.full_name || (intake ? caseData.creator?.full_name : null) || "Not recorded"}</dd></div>
          </dl>
        </section>

        <section className={`admin-panel ${styles.card}`} aria-labelledby="workflow-history-heading">
          <h2 id="workflow-history-heading" className={styles.workflowHeading}>Transition History</h2>
          {logs.length ? <ul className={styles.history}>
            {logs.map((log, index) => <li key={`${log.created_at}-${index}`}>
              <strong>{log.outcome || "Outcome not recorded"}</strong>
              {log.next_stage && <p>
                {nonLupon && log.previous_stage && <>{log.previous_stage} {"→"} </>}{log.next_stage}
              </p>}
              <p className={styles.workflowLabel}>{manilaDateTime(log.created_at)} {"·"} {log.actor?.full_name || "Actor not recorded"}</p>
              {log.notes && <p className={styles.narrative}>{log.notes}</p>}
            </li>)}
          </ul> : <p className={styles.workflowEmpty}>No transitions recorded.</p>}
        </section>
      </div>

      {(!member || choices.length > 0) && <section className={`admin-panel ${styles.card}`} aria-labelledby="workflow-transition-heading">
        <h2 id="workflow-transition-heading" className={styles.workflowHeading}>Record Workflow Transition</h2>
        {choices.length ? <form onSubmit={record} className={styles.workflowForm}>
          <label>Outcome<select required value={outcome} disabled={saving} onChange={(event) => setOutcome(event.target.value)}>
            <option value="">Select outcome</option>
            {choices.map(({ outcome: label }) => <option key={label}>{label}</option>)}
          </select></label>
          <dl className={styles.nextStage}>
            <dt>Next Stage</dt>
            <dd aria-live="polite">{nextStage || "Select an outcome first."}</dd>
          </dl>
          <label>Transition Notes<textarea maxLength={4000} rows={3} value={notes} disabled={saving} onChange={(event) => setNotes(event.target.value)} /></label>
          {error && <p role="alert" className="text-danger">{error}</p>}
          <button disabled={!canSubmit} className={`admin-button admin-button-primary ${styles.recordTransition}`} type="submit">
            {saving ? "Recording…" : "Record Transition"}
          </button>
        </form> : <p className={styles.workflowEmpty}>No transitions are available for this case.</p>}
      </section>}
    </div>
  </div>;
}
