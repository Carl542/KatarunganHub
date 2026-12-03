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
  ["default_venue", "Default Hearing Venue", ["Barangay Hall – Session Room", "Barangay Hall – Main Office", "Pangkat Mediation Room"]],
];
const EDITABLE_KEYS = [...PROFILE_FIELDS, ...GENERAL_FIELDS].map(([key]) => key);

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

function SettingField({ label, value, onChange, options, disabled, type = "text", help, onValidityChange, wide }) {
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
          aria-describedby={help ? `${id}-help` : undefined}
          onInvalid={() => onValidityChange?.(false)}
          onChange={(event) => {
            onValidityChange?.(event.target.validity.valid);
            onChange(event.target.value);
          }}
        />
      )}
      {help && <p id={`${id}-help`} className="text-xs font-normal text-foreground-muted">{help}</p>}
    </div>
  );
}

function Feedback({ error, children }) {
  return <p role={error ? "alert" : "status"} className={`${styles.feedback} ${error ? styles.error : styles.success}`}>{children}</p>;
}

function NotificationSettings() {
  const [gateway, setGateway] = useState({ state: "unknown", provider: "" });
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("KatarunganHub test message. No action is required.");
  const [sendingTest, setSendingTest] = useState(false);
  const [sendingReminders, setSendingReminders] = useState(false);
  const [reminderResult, setReminderResult] = useState(null);
  const [reminderError, setReminderError] = useState(false);
  const advanced = useRef(null);
  const phoneInput = useRef(null);
  const testInFlight = useRef(false);
  const remindersInFlight = useRef(false);
  const labels = { unknown: "Not verified", connected: "Connected", unavailable: "Not configured", error: "Error" };

  function openTest() {
    advanced.current.open = true;
    phoneInput.current.focus();
  }

  async function sendTest(event) {
    event.preventDefault();
    if (testInFlight.current || !phone.trim()) return;
    testInFlight.current = true;
    setSendingTest(true);
    const number = phone.trim();
    const normalized = number.startsWith("0") ? `+63${number.slice(1)}` : number.startsWith("+63") ? number : `+63${number}`;
    try {
      const result = await apiFetch("/settings/test-sms", {
        method: "POST",
        body: JSON.stringify({ phoneNumber: normalized, message }),
      });
      setGateway({ state: result.success && result.provider ? "connected" : "error", provider: result.success ? result.provider || "" : "" });
    } catch (error) {
      setGateway({ state: /no sms gateway configured/i.test(error.message) ? "unavailable" : "error", provider: "" });
    } finally {
      testInFlight.current = false;
      setSendingTest(false);
    }
  }

  async function sendReminders() {
    if (remindersInFlight.current) return;
    remindersInFlight.current = true;
    setSendingReminders(true);
    setReminderError(false);
    setReminderResult(null);
    try {
      const result = await apiFetch("/schedules/send-reminders", { method: "POST" });
      setReminderResult(result.remindersSent);
    } catch {
      setReminderError(true);
    } finally {
      remindersInFlight.current = false;
      setSendingReminders(false);
    }
  }

  return (
    <Card id="notification-settings-heading" icon="mail" title="Notification Settings" description="SMS verification and hearing reminders.">
      <div className={styles.gateway}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-semibold">SMS Gateway</h3>
            <span role="status" className={`${styles.badge} ${!sendingTest && gateway.state === "connected" ? styles.success : !sendingTest && gateway.state === "error" ? styles.error : ""}`}>
              {sendingTest ? "Testing…" : labels[gateway.state]}
            </span>
          </div>
          <p className="mt-1 text-sm text-foreground-muted">Provider: {gateway.provider || "Unverified"}</p>
        </div>
        <button type="button" onClick={openTest} className={`admin-button admin-button-secondary ${styles.button}`}>Test Connection</button>
      </div>
      <div className={styles.reminders}>
        <Icon name="calendar" className="mt-0.5 size-5 shrink-0 text-primary" />
        <div>
          <h3 className="font-display font-semibold">Automated Hearing Reminders</h3>
          <p className="mt-1 text-sm text-foreground-muted">The system checks for hearings scheduled for the next day and reminds the complainant and respondent. This timing is fixed.</p>
        </div>
      </div>
      <details ref={advanced} className={styles.advanced}>
        <summary>Advanced SMS and reminder tools</summary>
        <div className={styles.advancedContent}>
          <form onSubmit={sendTest} className={styles.fields}>
            <p className={`${styles.wide} text-sm text-foreground-muted`}>Verification sends one real test SMS to the number you enter.</p>
            <label className={styles.field}>
              <span>Test recipient <span aria-hidden="true" className="text-danger">*</span></span>
              <input ref={phoneInput} className={styles.control} type="tel" autoComplete="off" required value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <label className={styles.field}>
              <span>Message</span>
              <textarea className={styles.control} rows={2} value={message} onChange={(event) => setMessage(event.target.value)} />
            </label>
            <button type="submit" disabled={sendingTest || !phone.trim()} className={`admin-button admin-button-secondary ${styles.button} justify-self-start`}>
              <Icon name={sendingTest ? "refresh-cw" : "send"} className={sendingTest ? "motion-safe:animate-spin" : undefined} />
              {sendingTest ? "Sending…" : "Send Test SMS"}
            </button>
          </form>
          {gateway.state === "connected" && <Feedback>{gateway.provider} accepted the test SMS request. Check the recipient phone to confirm delivery.</Feedback>}
          {gateway.state === "unavailable" && <Feedback error>The server has no SMS gateway configured.</Feedback>}
          {gateway.state === "error" && <Feedback error>The SMS test failed. Check the number and server configuration.</Feedback>}
          <div className={styles.manual}>
            <p className="text-sm text-foreground-muted">Send reminders for tomorrow’s scheduled hearings that have not already been reminded.</p>
            <button type="button" disabled={sendingReminders} onClick={sendReminders} className={`admin-button admin-button-secondary ${styles.button} justify-self-start`}>
              <Icon name={sendingReminders ? "refresh-cw" : "bell"} className={sendingReminders ? "motion-safe:animate-spin" : undefined} />
              {sendingReminders ? "Processing…" : "Send Hearing Reminders"}
            </button>
            {reminderError && <Feedback error>Couldn’t process hearing reminders. Try again.</Feedback>}
            {reminderResult != null && <Feedback>{reminderResult === 0 ? "No hearings needed reminders." : `Processed reminders for ${reminderResult} hearing${reminderResult === 1 ? "" : "s"}.`}</Feedback>}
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
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [emailValid, setEmailValid] = useState(true);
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
  }, []);

  const dirty = values && original && EDITABLE_KEYS.some((key) => values[key] !== original[key]);

  function change(key, value) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setSaved(false);
    setSaveError("");
  }

  function discard() {
    setValues(original);
    setEmailValid(true);
    setSaved(false);
    setSaveError("");
  }

  async function save(event) {
    event.preventDefault();
    if (saveInFlight.current || !dirty || !emailValid) return;
    saveInFlight.current = true;
    setSaving(true);
    setSaved(false);
    setSaveError("");
    try {
      const changes = Object.fromEntries(EDITABLE_KEYS.filter((key) => values[key] !== original[key]).map((key) => [key, values[key]]));
      await apiFetch("/settings", { method: "PATCH", body: JSON.stringify(changes) });
      setOriginal(values);
      setSaved(true);
    } catch {
      setSaveError("Couldn’t save system settings. Your edits are still available.");
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  }

  function profileField(key, label, type, wide) {
    return <SettingField key={key} {...{ label, type, wide }} value={values[key]} disabled={saving} onChange={(value) => change(key, value)}
      onValidityChange={key === "official_email" ? setEmailValid : undefined}
      help={key === "barangay_contact" ? "Contact number listed in the barangay profile." : undefined} />;
  }

  return (
    <div className={styles.page}>
      <header>
        <h1 className="font-display text-2xl font-semibold sm:text-3xl">System Settings</h1>
        <p className="mt-1 text-sm text-foreground-muted">Manage barangay information, notification services, and general system configurations.</p>
      </header>

      {loadError && <Feedback error>{loadError}</Feedback>}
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
              <Card id="general-settings-heading" icon="settings" title="General Settings" description="Store office hours and the preferred hearing venue as administrative information. Set the actual venue when scheduling a hearing.">
                <div className={styles.fields}>
                  {GENERAL_FIELDS.map(([key, label, options]) => (
                    <SettingField key={key} {...{ label, options }} disabled={saving} value={values[key]} onChange={(value) => change(key, value)} />
                  ))}
                </div>
                <p className="mt-3 text-xs text-foreground-muted">Case references use the system’s fixed prefix and current calendar year.</p>
              </Card>
            </div>
          </div>
          <form id={FORM_ID} onSubmit={save} className={styles.footer} aria-busy={saving}>
            {saveError && <Feedback error>{saveError}</Feedback>}
            {!emailValid && <Feedback error>Enter a valid official email address or leave it blank.</Feedback>}
            {saved && <Feedback>System settings saved. The change is recorded in Audit Logs.</Feedback>}
            <div className={styles.actions}>
              <button type="button" disabled={!dirty || saving} onClick={discard} className={`admin-button admin-button-secondary ${styles.button}`}>Discard Changes</button>
              <button type="submit" disabled={!dirty || !emailValid || saving} className={`admin-button admin-button-primary ${styles.button} ${styles.save}`}>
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
