import { useRef } from "react";
import Icon from "@/components/Icon";
import UserPicker from "@/components/UserPicker";
import styles from "./AdminLuponProfiles.module.css";

const DETAILS = [
  { key: "term", label: "Term", icon: "calendar" },
  { key: "contact", label: "Contact", icon: "phone" },
  { key: "availability", label: "Availability", icon: "clock" },
  { key: "skill", label: "Specialization", icon: "shield" },
];

function Field({ label, icon, wide = false, children }) {
  return (
    <label className={`grid min-w-0 gap-1 ${wide ? styles.fullWidth : ""}`}>
      <span className="text-sm font-semibold">{label}</span>
      <span className={`relative block min-w-0 ${icon ? styles.withIcon : ""}`}>
        {icon && <Icon name={icon} className={styles.fieldIcon} />}
        {children}
      </span>
    </label>
  );
}

function OfficialCard({ official, onEdit, onRemove, removing }) {
  const name = official.profile?.full_name || "Unassigned";
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const status = official.profile?.status || "Active";

  return (
    <article className={styles.official}>
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-primary-light font-display text-lg font-semibold text-primary" aria-hidden="true">{initials}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="font-display text-base font-bold wrap-break-word">{name}</h3>
            <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${status === "Active" ? "bg-accent/15 text-accent" : "bg-muted text-foreground-muted"}`}>{status}</span>
          </div>
          <p className="mt-1 text-sm font-medium text-primary">{official.position}</p>
        </div>
      </div>

      <dl className="mt-3 text-sm">
        {DETAILS.map(({ key, label, icon }) => (
          <div key={key} className={styles.detail}>
            <dt className="flex items-center gap-2 text-foreground-muted">
              <Icon name={icon} className="size-4 shrink-0" />{label}
            </dt>
            <dd className="min-w-0 text-right font-medium wrap-break-word">{official[key] || "—"}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-3 flex gap-2 rounded-lg bg-[#f6f3ec] p-3 text-sm">
        <Icon name="info" className="mt-0.5 size-4 shrink-0 text-warning" />
        <div className="min-w-0">
          <p className="font-semibold">Conflict of interest</p>
          <p className="whitespace-pre-wrap wrap-break-word text-foreground-muted">{official.conflict_notes || "None declared."}</p>
        </div>
      </div>

      <div className={styles.actions}>
        <button type="button" onClick={() => onEdit(official)} aria-label={`Edit ${name}`} className="admin-button admin-button-secondary">
          <Icon name="edit" /> Edit
        </button>
        <button type="button" onClick={() => onRemove(official.id)} disabled={removing} aria-busy={removing} aria-label={`Remove ${name}`} className={`admin-button ${styles.remove}`}>
          <Icon name={removing ? "refresh-cw" : "trash"} className={removing ? "motion-safe:animate-spin" : undefined} />
          {removing ? "Removing…" : "Remove"}
        </button>
      </div>
    </article>
  );
}

export default function AdminLuponProfiles({
  form, setForm, eligibleRoles, editingId, formError, submitting, onSubmit, onClear,
  total, officials, query, onQueryChange, loading, loadError, removeError, onRetry, onEdit, onRemove, removingId,
}) {
  const formHeading = useRef(null);
  const update = (key, value) => setForm((previous) => ({ ...previous, [key]: value }));

  function editOfficial(official) {
    onEdit(official);
    requestAnimationFrame(() => formHeading.current?.focus());
  }

  return (
    <>
      <div className={styles.pageHeading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Lupon Profiles</h1>
          <p className="mt-1 text-sm text-foreground-muted">Manage Lupon and Pangkat member records.</p>
        </div>
        <div className={styles.search}>
          <Icon name="search" className={styles.fieldIcon} />
          <input
            type="search"
            aria-label="Search by name or position"
            placeholder="Search by name or position"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            className={styles.control}
          />
        </div>
      </div>

      <div className={styles.layout}>
        <section className={`admin-panel ${styles.panel}`} aria-labelledby="lupon-form-heading">
          <div className={styles.panelHeading}>
            <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-primary-light text-primary"><Icon name="user-plus" className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <h2 id="lupon-form-heading" tabIndex={-1} ref={formHeading} className="font-display text-lg font-semibold">{editingId ? "Edit Lupon Profile" : "Register Lupon Profile"}</h2>
              <p className="mt-1 text-sm text-foreground-muted">Assign an existing barangay official and record their service details.</p>
            </div>
          </div>
          <form onSubmit={onSubmit} className={styles.form}>
            <Field label={<>Barangay official <span aria-hidden="true" className="text-danger">*</span></>} wide>
              <span className={styles.picker}>
                <UserPicker required roles={eligibleRoles} value={form.profileId} onChange={(value) => update("profileId", value)} placeholder="Select official" />
              </span>
            </Field>
            <Field label="Position">
              <select className={styles.control} value={form.position} onChange={(event) => update("position", event.target.value)}>
                <option>Pangkat Chairperson</option>
                <option>Pangkat Secretary</option>
                <option>Lupon Member</option>
              </select>
            </Field>
            <Field label="Term" icon="calendar">
              <input className={styles.control} value={form.term} onChange={(event) => update("term", event.target.value)} placeholder="2025–2027" />
            </Field>
            <Field label="Contact" icon="phone">
              <input className={styles.control} inputMode="tel" value={form.contact} onChange={(event) => update("contact", event.target.value)} placeholder="Enter contact number" />
            </Field>
            <Field label="Availability" icon="clock">
              <input className={styles.control} value={form.availability} onChange={(event) => update("availability", event.target.value)} placeholder="Weekday mornings" />
            </Field>
            <Field label="Specialization" icon="shield" wide>
              <input className={styles.control} value={form.skill} onChange={(event) => update("skill", event.target.value)} placeholder="Enter specialization" />
            </Field>
            <Field label="Conflict notes" wide>
              <textarea rows={2} className={styles.control} value={form.conflictNotes} onChange={(event) => update("conflictNotes", event.target.value)} placeholder="Add any declared conflicts of interest…" />
            </Field>
            {formError && <p role="alert" className={`${styles.fullWidth} text-sm text-danger`}>{formError}</p>}
            <div className={`${styles.actions} ${styles.fullWidth}`}>
              <button type="button" onClick={onClear} className="admin-button admin-button-secondary">Clear</button>
              <button type="submit" disabled={submitting} aria-busy={submitting} className={`admin-button admin-button-primary ${styles.submit}`}>
                <Icon name={submitting ? "refresh-cw" : editingId ? "edit" : "plus"} className={submitting ? "motion-safe:animate-spin" : undefined} />
                {submitting ? "Saving…" : editingId ? "Update Lupon Profile" : "Add Lupon Profile"}
              </button>
            </div>
          </form>
        </section>

        <section className={`admin-panel ${styles.panel}`} aria-labelledby="registered-officials-heading" aria-busy={loading}>
          <div className={styles.panelHeading}>
            <h2 id="registered-officials-heading" className="font-display text-lg font-semibold">Registered Officials</h2>
            {!loading && !loadError && <span className="rounded-md bg-primary-light px-2 py-0.5 text-xs font-semibold text-primary">{total} {total === 1 ? "official" : "officials"}</span>}
          </div>
          <div className={styles.list}>
            {loading && <p role="status" className="flex items-center gap-2 text-sm text-foreground-muted"><Icon name="refresh-cw" className="size-4 motion-safe:animate-spin" />Loading officials…</p>}
            {!loading && loadError && (
              <div role="alert" className="grid justify-items-start gap-2 text-sm">
                <p className="font-semibold text-danger">Couldn’t load registered officials.</p>
                <p className="wrap-break-word text-foreground-muted">{loadError}</p>
                <button type="button" onClick={onRetry} className="admin-button admin-button-secondary">Try again</button>
              </div>
            )}
            {removeError && <p role="alert" className="wrap-break-word text-sm text-danger">{removeError}</p>}
            {!loading && !loadError && (
              <>
                {total === 0 && <p role="status" className="text-sm text-foreground-muted">No officials registered yet.</p>}
                {total > 0 && officials.length === 0 && <p role="status" className="wrap-break-word text-sm text-foreground-muted">No officials match “{query}”.</p>}
                {officials.map((official) => (
                  <OfficialCard key={official.id} official={official} onEdit={editOfficial} onRemove={onRemove} removing={removingId === official.id} />
                ))}
              </>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
