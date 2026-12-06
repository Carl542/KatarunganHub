"use client";

import { useEffect, useId, useRef, useState } from "react";
import { apiFetch } from "@/lib/apiClient";
import { ROLES } from "@/lib/roles";
import Icon from "./Icon";
import styles from "./SecretaryAccountMenu.module.css";

export default function SecretaryAccountMenu({ fullName, initials, roleLabel, pathname }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState(null);
  const container = useRef(null);
  const trigger = useRef(null);
  const menu = useRef(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    menu.current.querySelector("button").focus();
    function dismiss(event) {
      if (!container.current.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  useEffect(() => {
    setOpen(false);
    setDialog(null);
  }, [pathname]);

  function handleKeys(event) {
    if (event.target !== trigger.current && !menu.current?.contains(event.target)) return;
    if (!open) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      trigger.current.focus();
      return;
    }
    const items = [...menu.current.querySelectorAll("button")];
    const index = items.indexOf(document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  }

  function openDialog(name) {
    setOpen(false);
    setDialog(name);
  }

  return (
    <div ref={container} className={styles.container} onKeyDown={handleKeys}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
      <button ref={trigger} type="button" className={`admin-identity ${styles.trigger}`}
        aria-label={`Account options for ${fullName}, ${roleLabel}`} aria-expanded={open} aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}>
        <span className="admin-avatar font-display" aria-hidden="true">{initials}</span>
        <span className={`min-w-0 text-left ${styles.identityText}`}>
          <span className="block truncate font-semibold" title={fullName}>{fullName}</span>
          <span className="block text-xs text-foreground-muted">{roleLabel}</span>
        </span>
        <Icon name="chevron-right" className={styles.chevron} />
      </button>
      {open && <div id={menuId} ref={menu} className={styles.dropdown}>
        <button type="button" onClick={() => openDialog("profile")}><Icon name="user" />My Profile</button>
        <button type="button" onClick={() => openDialog("password")}><Icon name="lock" />Change Password</button>
      </div>}
      {dialog && <AccountDialog mode={dialog} trigger={trigger}
        onClose={() => setDialog(null)} />}
    </div>
  );
}

function AccountDialog({ mode, trigger, onClose }) {
  const ref = useRef(null);
  const title = useId();
  const profile = mode === "profile";
  useEffect(() => {
    const element = ref.current;
    const returnFocus = trigger.current;
    element.showModal();
    return () => {
      element.close();
      returnFocus?.focus();
    };
  }, [trigger]);

  return (
    <dialog ref={ref} aria-labelledby={title} className={styles.dialog}
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <div className={styles.dialogHeading}>
        <h2 id={title} className="font-display text-xl font-semibold">{profile ? "My Profile" : "Change Password"}</h2>
        <button type="button" onClick={onClose} className="admin-button admin-button-secondary admin-icon-button" aria-label="Close dialog"><Icon name="close" /></button>
      </div>
      {profile ? <ProfileForm /> : <PasswordForm />}
    </dialog>
  );
}

function ProfileForm() {
  const [profile, setProfile] = useState(null);
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    apiFetch("/users/me").then((data) => {
      if (active) {
        setProfile(data);
        setPhone(data.phone_number ?? "");
      }
    }).catch(() => { if (active) setError("Could not load your profile."); });
    return () => { active = false; };
  }, [attempt]);

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const data = await apiFetch("/users/me", { method: "PATCH", body: JSON.stringify({ phoneNumber: phone }) });
      setProfile(data);
      setPhone(data.phone_number ?? "");
      setStatus("Contact number updated.");
    } catch (error) {
      setError(error.message || "Could not save your contact number.");
    } finally {
      setBusy(false);
    }
  }

  if (!profile) {
    return error ? <div>
      <p role="alert" className="text-danger">{error}</p>
      <button type="button" className="admin-button admin-button-secondary mt-3"
        onClick={() => { setError(""); setAttempt(attempt + 1); }}>Retry</button>
    </div> : <p role="status">Loading your profile&hellip;</p>;
  }

  return (
    <form onSubmit={save} className={styles.form}>
      <dl className={styles.profileFields}>
        <div><dt>Full Name</dt><dd>{profile.full_name}</dd></div>
        <div><dt>Assigned Role</dt><dd>{ROLES[profile.role]}</dd></div>
        <div><dt>Login Email</dt><dd>{profile.email ?? "Not provided"}</dd></div>
        <div><dt>Address</dt><dd>{profile.address || "Not provided"}</dd></div>
      </dl>
      <label className={styles.field}>Contact Number
        <input type="tel" autoComplete="tel" maxLength={32} value={phone} disabled={busy}
          placeholder="Not provided" onChange={(event) => { setPhone(event.target.value); setStatus(""); }} />
      </label>
      <p className="text-xs text-foreground-muted">You can update your contact number here. Assigned role and permissions are read-only.</p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      {status && <p role="status" className={styles.success}>{status}</p>}
      <footer className={styles.footer}>
        <button type="submit" className="admin-button admin-button-primary"
          disabled={busy || phone.trim() === (profile.phone_number ?? "")}>{busy ? "Saving…" : "Save Contact Number"}</button>
      </footer>
    </form>
  );
}

const emptyPasswords = { currentPassword: "", password: "", confirmation: "" };

function PasswordForm() {
  const [values, setValues] = useState(emptyPasswords);
  const [visible, setVisible] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const hintId = useId();
  const fields = [["currentPassword", "Current Password"], ["password", "New Password"], ["confirmation", "Confirm New Password"]];

  async function submit(event) {
    event.preventDefault();
    if (busy || done) return;
    setError("");
    if (values.password !== values.confirmation) return setError("New passwords do not match.");
    if (values.password === values.currentPassword) return setError("Use a different new password.");
    if (new TextEncoder().encode(values.password).length > 72) return setError("The new password must fit within 72 bytes.");
    setBusy(true);
    try {
      await apiFetch("/users/me/password", {
        method: "POST", body: JSON.stringify({ currentPassword: values.currentPassword, password: values.password }),
      });
      setValues(emptyPasswords);
      setVisible({});
      setDone(true);
    } catch (error) {
      setError(error.message || "Could not change your password.");
    } finally {
      setBusy(false);
    }
  }

  if (done) return <p role="status" className={styles.success}>Password updated successfully.</p>;

  return (
    <form onSubmit={submit} className={styles.form}>
      {fields.map(([name, label]) => (
        <div key={name} className={styles.passwordField}>
          <label className={styles.field}>{label}
            <input required minLength={name === "currentPassword" ? undefined : 6}
              aria-describedby={name === "password" ? hintId : undefined}
              type={visible[name] ? "text" : "password"} disabled={busy} value={values[name]}
              autoComplete={name === "currentPassword" ? "current-password" : "new-password"}
              onChange={(event) => setValues({ ...values, [name]: event.target.value })} />
          </label>
          <button className={styles.visibility} type="button" aria-label={`${visible[name] ? "Hide" : "Show"} ${label.toLowerCase()}`}
            onClick={() => setVisible({ ...visible, [name]: !visible[name] })}>
            <Icon name={visible[name] ? "eye-off" : "eye"} />
          </button>
        </div>
      ))}
      <p id={hintId} className="text-xs text-foreground-muted">Use at least six characters. Your new password must differ from your current one.</p>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <footer className={styles.footer}>
        <button type="submit" disabled={busy || Object.values(values).some((value) => !value)}
          className="admin-button admin-button-primary">{busy ? "Updating…" : "Update Password"}</button>
      </footer>
    </form>
  );
}
