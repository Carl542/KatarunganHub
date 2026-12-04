"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ROLES } from "@/lib/roles";
import styles from "./UserAccounts.module.css";

export default function AccountDialog({ user, mode, roles, canChangeRole, onClose, onSave }) {
  const dialog = useRef(null);
  const headingId = useId();
  const [name, setName] = useState(user.full_name || "");
  const [phone, setPhone] = useState(user.phone_number || "");
  const [role, setRole] = useState(user.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const editing = mode === "edit";
  const roleChanged = canChangeRole && role !== user.role;
  const dirty = name.trim() !== (user.full_name || "").trim()
    || phone.trim() !== (user.phone_number || "").trim() || roleChanged;

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  async function copyIdentifier() {
    try {
      await navigator.clipboard.writeText(user.email);
      setCopyStatus("Copied.");
    } catch {
      setCopyStatus("Could not copy automatically. Select the identifier to copy it.");
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (!dirty || !name.trim() || saving) return;
    if (roleChanged && !window.confirm(`Change ${user.full_name}'s role to ${ROLES[role]}?`)) return;

    const changes = {};
    if (name.trim() !== (user.full_name || "").trim()) changes.full_name = name.trim();
    if (phone.trim() !== (user.phone_number || "").trim()) changes.phone_number = phone.trim() || null;
    if (roleChanged) changes.role = role;

    setError("");
    setSaving(true);
    try {
      await onSave(user.id, changes);
      onClose();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby={headingId} className={styles.dialog} onCancel={(event) => {
      event.preventDefault();
      if (!saving) onClose();
    }}>
      <h2 id={headingId} className="font-display text-xl font-semibold">{editing ? "Edit Account" : "View Account"}</h2>
      {editing ? (
        <form onSubmit={submit} className={styles.dialogForm}>
          <label>Full name<input className={styles.control} value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label>Phone number<input className={styles.control} type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="Not provided" /></label>
          <label>Role
            <select className={styles.control} value={role} onChange={(event) => setRole(event.target.value)} disabled={!canChangeRole}>
              {roles.map((option) => <option key={option} value={option}>{ROLES[option]}</option>)}
            </select>
          </label>
          {error && <p role="alert" className="text-danger">{error}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className="admin-button admin-button-secondary" disabled={saving} onClick={onClose}>Cancel</button>
            <button type="submit" className="admin-button admin-button-primary" disabled={!dirty || !name.trim() || saving}>
              {saving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className={styles.details}>
            <dt>Name</dt><dd>{user.full_name || "Not provided"}</dd>
            <dt>Login Email / ID</dt>
            <dd>
              <div className={styles.identifier}>
                <span className="select-all">{user.email || "Not provided"}</span>
                {user.email && <button type="button" className="admin-button admin-button-secondary" onClick={copyIdentifier}>Copy</button>}
              </div>
              {copyStatus && <p role="status" className="text-sm text-foreground-muted">{copyStatus}</p>}
            </dd>
            <dt>Role</dt><dd>{ROLES[user.role] || user.role}</dd>
            <dt>Phone Number</dt><dd>{user.phone_number?.trim() || "Not provided"}</dd>
            <dt>Status</dt><dd>{user.status || "Active"}</dd>
          </dl>
          <div className={styles.dialogActions}>
            <button type="button" className="admin-button admin-button-secondary" onClick={onClose}>Close</button>
          </div>
        </>
      )}
    </dialog>
  );
}
