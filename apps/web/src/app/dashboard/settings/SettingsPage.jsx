"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import { apiFetch } from "@/lib/apiClient";
import Icon from "@/components/Icon";
import styles from "./Settings.module.css";

const FORM_ID = "admin-settings-form";
const DEFAULT_SEAL = "/images/barangay-seal.png";
const PROFILE_FIELDS = [
  ["barangay_name", "Barangay Name"],
  ["municipality", "Municipality/City"],
  ["province", "Province"],
  ["barangay_address", "Complete Address"],
  ["barangay_contact", "Official Contact Number"],
  ["official_email", "Official Email"],
];
const GENERAL_FIELDS = [
  ["office_hours", "Office Hours", ["Monday–Friday, 8:00 AM–5:00 PM", "Monday–Saturday, 8:00 AM–5:00 PM", "Daily, 8:00 AM–5:00 PM"]],
  ["default_venue", "Preferred Hearing Venue", ["Barangay Hall – Session Room", "Barangay Hall – Main Office", "Pangkat Mediation Room"]],
];
const EDITABLE_KEYS = [...PROFILE_FIELDS, ...GENERAL_FIELDS].map(([key]) => key);
const REQUIRED_PROFILE = ["barangay_name", "municipality", "province", "barangay_address"];
const PROFILE_LIMITS = { barangay_address: 240, barangay_contact: 40, official_email: 254 };

function profileError(key, value) {
  const text = value.trim();
  if (/[<>\u0000-\u001f\u007f]/.test(text)) return "Use plain text.";
  if (REQUIRED_PROFILE.includes(key) && !/\p{L}/u.test(text)) return "Enter a value containing letters.";
  if (key === "official_email" && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return "Enter a valid email address.";
  if (key === "barangay_contact" && text && (!/^\+?[\d(). -]+$/.test(text) || !/^\d{7,15}$/.test(text.replace(/\D/g, "")))) {
    return "Enter a contact number with 7 to 15 digits.";
  }
  return "";
}

function Card({ id, icon, title, description, children }) {
  return (
    <section className={`admin-panel ${styles.card}`} aria-labelledby={id}>
      <div className={styles.cardHeading}>
        <Icon name={icon} className="size-6 shrink-0 text-primary" />
        <div>
          <h2 id={id} className="font-display text-lg font-semibold">{title}</h2>
          <p className="mt-1 text-sm text-foreground-muted">{description}</p>
        </div>
      </div>
      {children}
    </section>
  );
}

function SettingField({ label, value, onChange, options, disabled, type = "text", error, maxLength, wide }) {
  const id = useId();
  return (
    <div className={`${styles.field} ${wide ? styles.wide : ""}`}>
      <label htmlFor={id}>{label}</label>
      {options ? (
        <div className={styles.selectWrap}>
          <select id={id} form={FORM_ID} disabled={disabled} className={styles.control} value={value} onChange={(event) => onChange(event.target.value)}>
            <option value="">Not configured</option>
            {value && !options.includes(value) && <option value={value}>{value}</option>}
            {options.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
          <span aria-hidden="true" className={styles.selectedValue}>{value || "Not configured"}</span>
          <Icon name="chevron-right" className={styles.selectChevron} />
        </div>
      ) : (
        <input
          id={id}
          form={FORM_ID}
          type={type}
          disabled={disabled}
          className={styles.control}
          value={value}
          maxLength={maxLength}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && <p id={`${id}-error`} className="text-xs font-normal text-danger">{error}</p>}
    </div>
  );
}

function Feedback({ error, children }) {
  return <p role={error ? "alert" : "status"} className={`${styles.feedback} ${error ? styles.error : styles.success}`}>{children}</p>;
}

function NotificationSettings() {
  const [gateway, setGateway] = useState({ state: "loading", provider: null });
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("KatarunganHub test message. No action is required.");
  const [busy, setBusy] = useState("");
  const [feedback, setFeedback] = useState(null);
  const inFlight = useRef(false);
  const labels = { loading: "Loading…", configured: "Configured", verified: "API verified", unavailable: "Not configured", error: "Unverified" };

  useEffect(() => {
    const controller = new AbortController();
    apiFetch("/settings/sms-gateway", { signal: controller.signal })
      .then((result) => { if (!controller.signal.aborted) setGateway(result); })
      .catch(() => { if (!controller.signal.aborted) setGateway({ state: "error", provider: null }); });
    return () => controller.abort();
  }, []);

  async function run(action, request) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(action);
    setFeedback(null);
    try {
      const result = await request();
      setFeedback({ text: result });
    } catch (error) {
      if (action === "verify") setGateway((previous) => ({ ...previous, state: error.status === 503 ? "unavailable" : "error" }));
      setFeedback({ error: true, text: error.message });
    } finally {
      inFlight.current = false;
      setBusy("");
    }
  }

  function verify() {
    return run("verify", async () => {
      const result = await apiFetch("/settings/sms-gateway/verify", { method: "POST" });
      setGateway(result);
      return `The server verified access to ${result.provider}. SMS delivery was not tested.`;
    });
  }

  function sendTest(event) {
    event.preventDefault();
    if (inFlight.current || !phone.trim() || !message.trim() || !window.confirm("Send one real test SMS to this recipient?")) return;
    return run("test", async () => {
      const result = await apiFetch("/settings/test-sms", { method: "POST", body: JSON.stringify({ phoneNumber: phone, message, confirmed: true }) });
      return `${result.provider} accepted the test SMS. Check the recipient’s handset to confirm delivery.`;
    });
  }

  function sendReminders() {
    if (inFlight.current || !window.confirm("Send SMS reminders for tomorrow’s scheduled hearings in Asia/Manila?")) return;
    return run("reminders", async () => {
      const { processed, errors } = await apiFetch("/schedules/send-reminders", { method: "POST", body: JSON.stringify({ confirmed: true }) });
      const summary = processed ? `Processed reminders for ${processed} hearing(s). Check Notifications for sending status.` : "No new hearing reminders were processed.";
      if (errors) throw new Error(`${summary} Could not claim ${errors} hearing(s).`);
      return summary;
    });
  }

  const sendDisabled = Boolean(busy) || !gateway.provider || gateway.state === "unavailable";
  return (
    <Card id="notification-settings-heading" icon="mail" title="Notification Settings" description="SMS verification and hearing reminders.">
      <div className={styles.gateway}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">SMS Gateway</h3>
            <span role="status" className={`${styles.badge} ${gateway.state === "verified" ? styles.success : gateway.state === "error" ? styles.error : ""}`}>
              {busy === "verify" ? "Verifying…" : labels[gateway.state]}
            </span>
          </div>
          <p className="mt-1 text-sm text-foreground-muted">Provider: {gateway.provider || "Unverified"}</p>
        </div>
        <button type="button" disabled={Boolean(busy) || ["loading", "unavailable"].includes(gateway.state)} onClick={verify} className={`admin-button admin-button-secondary ${styles.button}`}>Verify Connection</button>
      </div>
      {feedback && <Feedback error={feedback.error}>{feedback.text}</Feedback>}
      <div className={styles.reminders}>
        <Icon name="calendar" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <h3 className="font-display font-semibold">Hearing Reminders</h3>
          <p className="mt-1 text-sm text-foreground-muted">Send reminders to the complainant and respondent for hearings scheduled tomorrow.</p>
        </div>
      </div>
      <details className={styles.advanced}>
        <summary>Advanced SMS and reminder tools</summary>
        <div className={styles.advancedContent}>
          <form onSubmit={sendTest} className={styles.fields}>
            <label className={styles.field}>
              <span>Test recipient <span aria-hidden="true" className="text-danger">*</span></span>
              <input className={styles.control} type="tel" autoComplete="off" required maxLength={32} value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Message</span>
              <textarea className={styles.control} rows={2} required maxLength={160} value={message} onChange={(event) => setMessage(event.target.value)} />
            </label>
            <button type="submit" disabled={sendDisabled || !phone.trim() || !message.trim()} className={`admin-button admin-button-secondary ${styles.button} justify-self-start`}>
              <Icon name={busy === "test" ? "refresh-cw" : "send"} />
              {busy === "test" ? "Sending…" : "Send Test SMS"}
            </button>
          </form>
          <div className={styles.manual}>
            <button type="button" disabled={sendDisabled} onClick={sendReminders} className={`admin-button admin-button-secondary ${styles.button} justify-self-start`}>
              <Icon name={busy === "reminders" ? "refresh-cw" : "bell"} />
              {busy === "reminders" ? "Processing…" : "Send Hearing Reminders"}
            </button>
          </div>
        </div>
      </details>
    </Card>
  );
}

export default function SettingsPage() {
  const [values, setValues] = useState(null);
  const [original, setOriginal] = useState(null);
  const [seal, setSeal] = useState(DEFAULT_SEAL);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const saveInFlight = useRef(false);

  useEffect(() => {
    let ignore = false;
    apiFetch("/settings")
      .then((data) => {
        if (ignore) return;
        const loaded = Object.fromEntries(EDITABLE_KEYS.map((key) => [key, String(data[key] ?? "")]));
        setValues(loaded);
        setOriginal(loaded);
        if (typeof data.seal_url === "string" && /^(https?:\/\/|\/(?!\/))/.test(data.seal_url)) setSeal(data.seal_url);
      })
      .catch(() => { if (!ignore) setLoadError("Couldn’t load system settings. Refresh the page to try again."); });
    return () => { ignore = true; };
  }, [loadAttempt]);

  const dirty = values && original && EDITABLE_KEYS.some((key) => values[key] !== original[key]);
  const fieldErrors = Object.fromEntries(PROFILE_FIELDS.filter(([key]) => values?.[key] !== original?.[key])
    .map(([key]) => [key, profileError(key, values[key])]));
  const valid = !Object.values(fieldErrors).some(Boolean);

  useEffect(() => {
    if (!dirty) return;
    const preventDiscard = (event) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", preventDiscard);
    return () => window.removeEventListener("beforeunload", preventDiscard);
  }, [dirty]);

  function change(key, value) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setSaved("");
    setSaveError("");
  }

  function discard() {
    setValues(original);
    setSaved("");
    setSaveError("");
  }

  async function save(event) {
    event.preventDefault();
    if (saveInFlight.current || !dirty || !valid) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaved("");
    setSaveError("");
    try {
      const changes = Object.fromEntries(EDITABLE_KEYS.filter((key) => values[key] !== original[key]).map((key) => [key, values[key]]));
      const result = await apiFetch("/settings", { method: "PATCH", body: JSON.stringify(changes) });
      const persisted = { ...original, ...result.values };
      setValues(persisted);
      setOriginal(persisted);
      if (result.auditLogged) setSaved("System settings saved. The change is recorded in Audit Logs.");
      else setSaveError("System settings were saved, but the audit entry could not be confirmed.");
    } catch (error) {
      setSaveError(error.status === 400 ? error.message : "Couldn’t save system settings. Your edits are still available.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function profileField(key, label, type, wide) {
    return <SettingField key={key} {...{ label, type, wide }} value={values[key]} disabled={saving} onChange={(value) => change(key, value)}
      error={fieldErrors[key]} maxLength={PROFILE_LIMITS[key] || 120} />;
  }

  return (
    <div className={styles.page}>
      <header>
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">System Settings</h1>
        <p className="mt-1 text-sm text-foreground-muted">Manage barangay information, notification services, and general system configurations.</p>
      </header>

      {loadError && <div className={styles.loadState}>
        <Feedback error>Couldn’t load system settings.</Feedback>
        <button type="button" className="admin-button admin-button-secondary" onClick={() => { setLoadError(""); setLoadAttempt((previous) => previous + 1); }}>Retry</button>
      </div>}
      {!values && !loadError && <p role="status" className="text-sm text-foreground-muted">Loading settings configuration…</p>}

      {values && (
        <>
          <div className={styles.layout}>
            <Card id="barangay-profile-heading" icon="building" title="Barangay Profile" description="Information displayed on official documents and the public case-tracking page.">
              <div className={styles.profileTop}>
                <figure className={styles.seal}>
                  <Image src={seal} alt="Official barangay seal" width={112} height={112} unoptimized onError={() => setSeal(DEFAULT_SEAL)} />
                  <figcaption className="text-xs text-foreground-muted">Barangay seal (read-only)</figcaption>
                </figure>
                <div className={styles.fields}>
                  {profileField(...PROFILE_FIELDS[0], "text", true)}
                  {profileField(...PROFILE_FIELDS[1])}
                  {profileField(...PROFILE_FIELDS[2])}
                </div>
              </div>
              <div className={styles.fields}>
                {profileField(...PROFILE_FIELDS[3], "text", true)}
                {profileField(...PROFILE_FIELDS[4], "tel")}
                {profileField(...PROFILE_FIELDS[5], "email")}
              </div>
            </Card>
            <div className={styles.secondaryColumn}>
              <NotificationSettings />
              <Card id="general-settings-heading" icon="settings" title="General Settings" description="Set office hours and a venue preference. Hearing venues are selected when scheduling.">
                <div className={styles.fields}>
                  {GENERAL_FIELDS.map(([key, label, options]) => (
                    <SettingField key={key} {...{ label, options }} disabled={saving} value={values[key]} onChange={(value) => change(key, value)} />
                  ))}
                </div>
              </Card>
            </div>
          </div>
          <form id={FORM_ID} onSubmit={save} className={styles.footer} aria-busy={saving}>
            {saveError && <Feedback error>{saveError}</Feedback>}
            {saved && <Feedback>{saved}</Feedback>}
            <div className={styles.actions}>
              {dirty && <p role="status" className={styles.unsaved}>Unsaved changes</p>}
              <button type="button" disabled={!dirty || saving} onClick={discard} className={`admin-button admin-button-secondary ${styles.button}`}>Discard Changes</button>
              <button type="submit" disabled={!dirty || !valid || saving} className={`admin-button admin-button-primary ${styles.button} ${styles.save}`}>
                {saving ? <Icon name="refresh-cw" className="motion-safe:animate-spin" /> : (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 3h12l4 4v14H3V3zM7 3v6h10V3M7 21v-8h10v8" /></svg>
                )}
                {saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
