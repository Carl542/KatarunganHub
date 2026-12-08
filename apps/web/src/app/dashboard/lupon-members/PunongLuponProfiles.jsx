import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icon";
import StatCard from "@/components/StatCard";
import OfficialPicker from "./OfficialPicker";
import fields from "./AdminLuponProfiles.module.css";
import table from "../cases/SecretaryCaseRecords.module.css";
import styles from "./PunongLuponProfiles.module.css";

const columns = ["Official Name", "Membership", "Term", "Availability", "Status", "Actions"];
const detailFields = [
  ["term", "Term", 20], ["contact", "Contact", 40],
  ["availability", "Availability", 160], ["skill", "Specialization", 160],
];
const pageSize = 10;
const membership = "Lupon Member";
const statusOf = (record) => record.membershipStatus || "Status unavailable";
const nameOf = (record) => record.profile?.full_name || "Unlinked account";
const display = (value) => value?.trim() || "Not recorded";

function Status({ record }) {
  const status = statusOf(record);
  return <span className={styles.badge} data-status={status}>{status}</span>;
}

function ProfileDialog({ modal, close, submitting, onSubmit, form, setForm, picker, canRegister, formError }) {
  const dialog = useRef(null);
  const saving = useRef(false);
  const view = modal.mode === "view";
  const editing = modal.mode === "edit";
  const record = modal.record;
  const heading = view ? "Lupon Profile Details" : editing ? "Edit Lupon Profile" : "Register Lupon Profile";

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  function dismiss() {
    dialog.current.close();
    close();
  }

  async function save(event) {
    event.preventDefault();
    if (saving.current) return;
    saving.current = true;
    try {
      if (await onSubmit(event)) dismiss();
    } finally {
      saving.current = false;
    }
  }

  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="punong-lupon-dialog-heading"
    onCancel={(event) => { event.preventDefault(); if (!saving.current) dismiss(); }}>
    <header className={styles.dialogHeader}>
      <h2 id="punong-lupon-dialog-heading" className="font-display text-xl font-semibold">{heading}</h2>
      <button type="button" className="admin-button admin-button-secondary" aria-label="Close dialog"
        disabled={submitting} onClick={dismiss}><Icon name="x" /></button>
    </header>
    {view ? <>
      <div className={styles.identity}>
        <span className={styles.avatar} aria-hidden="true">{nameOf(record).trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase()}</span>
        <div><h3 className="font-display text-lg font-semibold">{nameOf(record)}</h3><p>{membership}</p></div>
        <Status record={record} />
      </div>
      <dl className={styles.details}>
        {detailFields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{display(record[key])}</dd></div>)}
        {record.position && record.position !== membership && <div className={fields.fullWidth}>
          <dt>Previous membership entry</dt><dd>{record.position}</dd>
        </div>}
        <div className={fields.fullWidth}><dt>Declared conflicts</dt><dd>{record.conflict_notes?.trim() || "None recorded"}</dd></div>
      </dl>
      <footer className={styles.dialogActions}><button type="button" className="admin-button admin-button-secondary" onClick={dismiss}>Close</button></footer>
    </> : <form onSubmit={save} className={styles.form}>
      <OfficialPicker {...picker} className={`${fields.fullWidth} ${fields.picker}`} labelClassName={styles.field} />
      <label className={styles.field}>Membership<input className={fields.control} value={membership} readOnly /></label>
      {detailFields.map(([key, label, limit]) => <label key={key} className={styles.field}>{label}
        <input className={fields.control} maxLength={limit} value={form[key]} disabled={submitting}
          inputMode={key === "contact" ? "tel" : undefined} placeholder={key === "term" ? "2025-2027" : undefined}
          onChange={(event) => update(key, event.target.value)} />
      </label>)}
      <label className={`${styles.field} ${fields.fullWidth}`}>Conflict Notes
        <textarea rows={3} maxLength={1000} className={fields.control} disabled={submitting} value={form.conflictNotes}
          onChange={(event) => update("conflictNotes", event.target.value)} />
      </label>
      {formError && <p role="alert" className={`${fields.fullWidth} text-sm text-danger`}>{formError}</p>}
      <footer className={`${styles.dialogActions} ${fields.fullWidth}`}>
        <button type="button" className="admin-button admin-button-secondary" disabled={submitting} onClick={dismiss}>Cancel</button>
        <button type="submit" className="admin-button admin-button-primary" disabled={submitting || (!editing && !canRegister)}>
          {submitting ? "Saving…" : editing ? "Save Changes" : "Register Profile"}
        </button>
      </footer>
    </form>}
  </dialog>;
}

export default function PunongLuponProfiles({
  profiles, loading, loadError, onRetry, form, setForm, picker, canRegister, formError,
  submitting, onSubmit, onClear, onEdit, onRemove, removeError, removingId,
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [modal, setModal] = useState(null);
  const register = useRef(null);
  const trigger = useRef(null);
  const statuses = [...new Set(profiles.map(statusOf))].sort();
  const search = query.trim().toLowerCase();
  const filtered = profiles.filter((record) => (!status || statusOf(record) === status)
    && [nameOf(record), membership, record.position].some((value) => value?.toLowerCase().includes(search)));
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages);
  const start = (currentPage - 1) * pageSize;
  const available = !loading && !loadError;
  const metrics = [
    ["Registered Officials", profiles.length, "users", "primary"],
    ["Active Members", profiles.filter((record) => statusOf(record) === "Active").length, "check-circle", "accent"],
    ["Inactive Members", profiles.filter((record) => statusOf(record) === "Inactive").length, "user", "brass"],
  ];

  function open(mode, element, record) {
    trigger.current = element;
    if (mode === "edit") onEdit(record);
    if (mode === "register") onClear();
    setModal({ mode, record });
  }

  function close() {
    setModal(null);
    onClear();
    requestAnimationFrame(() => (trigger.current?.isConnected ? trigger.current : register.current)?.focus());
  }

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div><h1 className="font-display text-2xl font-semibold sm:text-3xl">Lupon Profiles</h1>
        <p className="mt-1 text-sm text-foreground-muted">Manage standing Lupon membership records.</p></div>
      <button ref={register} type="button" className="admin-button admin-button-primary"
        onClick={(event) => open("register", event.currentTarget)}><Icon name="plus" />Register Lupon Profile</button>
    </header>
    <section className={styles.metrics} aria-label="Lupon membership totals">
      {metrics.map(([label, count, icon, color]) => <StatCard key={label} admin label={label} value={available ? count : "—"} icon={icon} color={color} />)}
    </section>
    <section className={`admin-panel ${styles.card}`} aria-labelledby="punong-lupon-filters">
      <h2 id="punong-lupon-filters" className="font-display text-lg font-semibold">Profile Filters</h2>
      <div className={`${table.filters} ${styles.filters}`}>
        <label>Search profiles<input type="search" value={query} placeholder="Name or membership" onChange={(event) => {
          setQuery(event.target.value); setPage(1);
        }} /></label>
        <label>Status<select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
          <option value="">All statuses</option>
          {status && !statuses.includes(status) && <option value={status}>{status}</option>}
          {statuses.map((value) => <option key={value}>{value}</option>)}
        </select></label>
        <button type="button" className="admin-button admin-button-secondary" disabled={!query && !status} onClick={() => {
          setQuery(""); setStatus(""); setPage(1);
        }}>Reset Filters</button>
      </div>
    </section>
    <section className={`admin-panel ${styles.card}`} aria-labelledby="punong-lupon-records" aria-busy={loading}>
      <div className={styles.heading}>
        <h2 id="punong-lupon-records" className="font-display text-lg font-semibold">Registered Officials</h2>
        {available && <p role="status" className="text-sm text-foreground-muted">{filtered.length} of {profiles.length} {profiles.length === 1 ? "official" : "officials"}</p>}
      </div>
      {loading && <p className={styles.message} role="status">Loading officials…</p>}
      {!loading && loadError && <div className={styles.message}>
        <p role="alert" className="text-danger">Could not load registered officials.</p>
        <button type="button" className="admin-button admin-button-secondary mt-2" onClick={onRetry}>Retry</button>
      </div>}
      {removeError && <p className={styles.message} role="alert">{removeError}</p>}
      {available && !filtered.length && <p className={styles.message}>{profiles.length ? "No officials match these filters." : "No officials registered yet."}</p>}
      {available && filtered.length > 0 && <>
        <table className={`${table.table} ${styles.table}`} aria-label="Registered officials">
          <colgroup>{columns.map((column) => <col key={column} />)}</colgroup>
          <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>{filtered.slice(start, start + pageSize).map((record) => <tr key={record.id}>
            <td className="font-semibold">{nameOf(record)}</td>
            <td>{membership}</td>
            <td>{display(record.term)}</td>
            <td>{display(record.availability)}</td>
            <td><Status record={record} /></td>
            <td><div className={styles.rowActions}>
              <button type="button" className="admin-button admin-button-secondary" aria-label={`View details for ${nameOf(record)}`}
                onClick={(event) => open("view", event.currentTarget, record)}>View Details</button>
              <button type="button" className="admin-button admin-button-secondary" aria-label={`Edit ${nameOf(record)}`}
                onClick={(event) => open("edit", event.currentTarget, record)}>Edit</button>
              <button type="button" className={`admin-button admin-button-secondary ${styles.remove}`} aria-label={`Remove ${nameOf(record)}`}
                disabled={Boolean(removingId)} onClick={() => onRemove(record.id)}>{removingId === record.id ? "Removing…" : "Remove"}</button>
            </div></td>
          </tr>)}</tbody>
        </table>
        <footer className={`${table.footer} ${styles.footer}`}>
          <p>Showing {start + 1}–{Math.min(start + pageSize, filtered.length)} of {filtered.length}</p>
          <nav className={table.pagination} aria-label="Lupon profile pages">
            <button type="button" className="admin-button admin-button-secondary" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
            <span>Page {currentPage} of {pages}</span>
            <button type="button" className="admin-button admin-button-secondary" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>Next</button>
          </nav>
        </footer>
      </>}
    </section>
    {modal && <ProfileDialog {...{ modal, close, submitting, onSubmit, form, setForm, picker, canRegister, formError }} />}
  </div>;
}
