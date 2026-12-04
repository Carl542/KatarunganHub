import { useEffect, useId, useRef, useState } from "react";
import Icon from "@/components/Icon";
import { ROLES } from "@/lib/roles";
import { useCurrentProfile } from "@/lib/useCurrentProfile";
import styles from "./UserAccounts.module.css";

const COLUMNS = ["Name", "Login Email", "Role", "Phone Number", "Status", "Actions"];

function initialsFor(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}

function NameField({ user, onSave }) {
  const name = user.full_name || "";
  const input = useRef(null);
  const [showHint, setShowHint] = useState(false);

  function showFullName() {
    const field = input.current;
    setShowHint(name && field.value === name && field.scrollWidth > field.clientWidth);
  }

  return (
    <div className={styles.nameCell} onPointerEnter={showFullName} onPointerLeave={() => setShowHint(false)}>
      <span className={styles.avatar} aria-hidden="true">{initialsFor(name)}</span>
      <input
        ref={input}
        key={name}
        defaultValue={name}
        aria-label={`Edit name for ${name || "this account"}`}
        onFocus={showFullName}
        onChange={() => setShowHint(false)}
        onKeyDown={(event) => { if (event.key === "Escape") setShowHint(false); }}
        onBlur={(event) => {
          setShowHint(false);
          if (event.target.value !== name) onSave(user.id, event.target.value);
        }}
        className={`${styles.control} ${styles.inlineEdit}`}
      />
      {showHint && <span aria-hidden="true" className={styles.nameHint}>{name}</span>}
    </div>
  );
}

function ActionsMenu({ user, resetting, onUpdate, onReset, isCurrentUser }) {
  const id = useId();
  const trigger = useRef(null);
  const popover = useRef(null);
  const [open, setOpen] = useState(false);
  const inactive = user.status === "Inactive";
  const name = user.full_name || "this account";

  useEffect(() => {
    if (!open) return;
    function reposition() {
      const panel = popover.current;
      const button = trigger.current;
      if (!panel?.matches(":popover-open") || !button) return;
      const anchor = button.getBoundingClientRect();
      const { width, height } = panel.getBoundingClientRect();
      const viewportWidth = document.documentElement.clientWidth;
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight;
      const bounds = button.closest("main")?.getBoundingClientRect();
      if (bounds && (anchor.bottom <= bounds.top || anchor.top >= Math.min(bounds.bottom, viewportHeight))) {
        panel.hidePopover();
        return;
      }
      panel.style.left = `${Math.max(8, Math.min(anchor.right - width, viewportWidth - width - 8))}px`;
      const below = anchor.bottom + 6;
      const above = anchor.top - height - 6;
      panel.style.top = `${Math.max(8, below + height <= viewportHeight - 8 ? below : above)}px`;
    }

    reposition();
    popover.current?.querySelector("[role=menuitem]:not(:disabled)")?.focus({ preventScroll: true });
    window.addEventListener("resize", reposition);
    window.visualViewport?.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    return () => {
      window.removeEventListener("resize", reposition);
      window.visualViewport?.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
    };
  }, [open]);

  function close() {
    popover.current.hidePopover();
    trigger.current.focus({ preventScroll: true });
  }

  function handleMenuKeys(event) {
    const items = [...popover.current.querySelectorAll("[role=menuitem]:not(:disabled)")];
    const current = items.indexOf(document.activeElement);
    let next;
    if (event.key === "ArrowDown") next = (current + 1) % items.length;
    else if (event.key === "ArrowUp") next = (current + items.length - 1) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    } else if (event.key === "Tab") {
      close();
      return;
    } else return;
    event.preventDefault();
    items[next]?.focus({ preventScroll: true });
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-label={`Actions for ${name}`}
        aria-haspopup="menu"
        aria-controls={id}
        aria-expanded={open}
        className={`admin-button admin-button-secondary ${styles.actionToggle}`}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" && !open) {
            event.preventDefault();
            popover.current.showPopover({ source: trigger.current });
          }
        }}
      >
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
        </svg>
      </button>
      <div ref={popover} id={id} popover="auto" role="menu" aria-label={`Account actions for ${name}`} className={styles.actionMenu} onToggle={(event) => setOpen(event.newState === "open")} onKeyDown={handleMenuKeys}>
        <button type="button" role="menuitem" tabIndex={-1} disabled={isCurrentUser} onClick={() => { close(); onUpdate(user.id, { status: inactive ? "Active" : "Inactive" }); }}>
          <Icon name={inactive ? "check-circle" : "x-circle"} className="size-4 shrink-0" />
          {inactive ? "Activate" : "Deactivate"}
        </button>
        <button type="button" role="menuitem" tabIndex={-1} disabled={resetting} aria-busy={resetting} onClick={() => { close(); onReset(user); }}>
          <Icon name={resetting ? "refresh-cw" : "lock"} className={`size-4 shrink-0 ${resetting ? "motion-safe:animate-spin" : ""}`} />
          {resetting ? "Resetting…" : "Reset Password"}
        </button>
      </div>
    </>
  );
}

function Cell({ label, children }) {
  return <td role="cell"><span className={styles.mobileLabel} aria-hidden="true">{label}</span>{children}</td>;
}

export default function UserAccountsTable({ users, roles, onSaveName, onSavePhone, onUpdate, onReset, resettingId }) {
  const currentUserId = useCurrentProfile()?.id;
  if (users.length === 0) return <p role="status" className={styles.empty}>No accounts match the current filters.</p>;

  return (
    <div className={styles.tableCard}>
      <table className={styles.table} role="table" aria-label="User accounts">
        <colgroup>{COLUMNS.map((column) => <col key={column} />)}</colgroup>
        <thead role="rowgroup">
          <tr role="row">{COLUMNS.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr>
        </thead>
        <tbody role="rowgroup">
          {users.map((user) => {
            const name = user.full_name || "this account";
            const phone = user.phone_number || "";
            return (
              <tr key={user.id} role="row">
                <Cell label="Name"><NameField user={user} onSave={onSaveName} /></Cell>
                <Cell label="Login Email">
                  <span className={styles.email}>{user.email || <span className="italic text-foreground-muted">No email set</span>}</span>
                </Cell>
                <Cell label="Role">
                  <select value={user.role} disabled={user.id === currentUserId} aria-label={`Role for ${name}`} title={ROLES[user.role]} onChange={(event) => onUpdate(user.id, { role: event.target.value })} className={`${styles.control} ${styles.roleControl}`}>
                    {roles.map((role) => <option key={role} value={role}>{ROLES[role]}</option>)}
                  </select>
                </Cell>
                <Cell label="Phone Number">
                  <input
                    key={phone}
                    defaultValue={phone}
                    inputMode="tel"
                    aria-label={`Phone number for ${name}`}
                    placeholder="Add phone…"
                    onBlur={(event) => { if (event.target.value !== phone) onSavePhone(user.id, event.target.value); }}
                    className={`${styles.control} ${styles.inlineEdit}`}
                  />
                </Cell>
                <Cell label="Status">
                  <span className={`${styles.status} ${user.status === "Inactive" ? styles.inactive : styles.active}`}>{user.status || "Active"}</span>
                </Cell>
                <Cell label="Actions"><ActionsMenu user={user} isCurrentUser={user.id === currentUserId} resetting={resettingId === user.id} onUpdate={onUpdate} onReset={onReset} /></Cell>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
