import { useRef, useState } from "react";
import Icon from "@/components/Icon";
import styles from "./LuponDirectory.module.css";

const columns = ["Official", "Position / Role", "Term", "Contact", "Availability", "Specialization", "Status", "Actions"];

function officialFields(official) {
  const position = official.position && official.position !== "Lupon Member"
    ? `Lupon Member (previous entry: ${official.position})`
    : "Lupon Member";
  return [position, official.term, official.contact, official.availability, official.skill, official.membershipStatus || "Status unavailable"];
}

export default function LuponDirectory({ officials, total, query, onQueryChange, loading, error, onRetry, initialsFor }) {
  const dialog = useRef(null);
  const viewButton = useRef(null);
  const [selected, setSelected] = useState(null);

  function openProfile(official, button) {
    viewButton.current = button;
    setSelected(official);
    dialog.current.showModal();
  }

  return (
    <div className={styles.directory}>
      <div className={styles.heading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Lupon Directory</h1>
          <p className="mt-1 text-sm text-foreground-muted">View Lupon membership records for case coordination and scheduling.</p>
        </div>
        <label className={styles.search}>
          <span className="sr-only">Search by name or position</span>
          <Icon name="search" className="size-4" aria-hidden="true" />
          <input type="search" placeholder="Search by name or position" value={query} onChange={(event) => onQueryChange(event.target.value)} />
        </label>
      </div>

      <section className={`admin-panel ${styles.panel}`} aria-labelledby="officials-directory" aria-busy={loading}>
        <div className={styles.heading}>
          <h2 id="officials-directory" className="font-display text-xl font-semibold">Officials Directory</h2>
          {!loading && !error && <p className="text-sm text-foreground-muted" role="status">
            {officials.length === total ? total : `${officials.length} of ${total}`} {total === 1 ? "official" : "officials"}
          </p>}
        </div>
        {loading ? <p className={styles.message} role="status">Loading officials…</p> : error ? (
          <div className={styles.message}>
            <p role="alert">Unable to load the directory.</p>
            <button type="button" onClick={onRetry} className="admin-button admin-button-secondary mt-2">Retry</button>
          </div>
        ) : officials.length === 0 ? (
          <p className={styles.message}>{total === 0 ? "No Lupon officials have been registered." : "No officials match your search."}</p>
        ) : (
          <table className={styles.table} role="table" aria-labelledby="officials-directory">
            <thead role="rowgroup"><tr role="row">{columns.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
            <tbody role="rowgroup">
              {officials.map((official) => {
                const name = official.profile?.full_name || "Unassigned";
                return (
                  <tr key={official.id} role="row">
                    <th scope="row" role="rowheader">
                      <span className={styles.person}><span className={styles.avatar} aria-hidden="true">{initialsFor(name)}</span>{name}</span>
                    </th>
                    {officialFields(official).map((value, index) => (
                      <td key={columns[index + 1]} role="cell">
                        <span className={styles.mobileLabel} aria-hidden="true">{columns[index + 1]}</span>
                        <span className={index === 0 && value ? styles.position : index === 5 ? `${styles.status} ${value === "Active" ? styles.active : ""}` : undefined}>{value || "—"}</span>
                      </td>
                    ))}
                    <td role="cell" className={styles.actions}>
                      <button type="button" className={`admin-button admin-button-secondary ${styles.view}`}
                        aria-label={`View profile for ${name}`} aria-haspopup="dialog"
                        onClick={(event) => openProfile(official, event.currentTarget)}>
                        <Icon name="eye" aria-hidden="true" /> View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <dialog ref={dialog} className={styles.profileDialog} aria-labelledby="official-profile-title"
        onClose={() => { setSelected(null); viewButton.current?.focus(); }}>
        <header>
          <h2 id="official-profile-title" className="font-display text-xl font-semibold">Official Profile</h2>
          {selected && <p className={styles.profileName}>{selected.profile?.full_name || "Unassigned"}</p>}
        </header>
        {selected && <dl className={styles.profileFields}>
          {officialFields(selected).map((value, index) => (
            <div key={columns[index + 1]}>
              <dt>{columns[index + 1]}</dt>
              <dd>{value || "—"}</dd>
            </div>
          ))}
          <div className={styles.conflict}>
            <dt>Conflict of interest</dt>
            <dd>{selected.conflict_notes?.trim() ? "Conflict-of-interest information is on file." : "No conflict-of-interest information is recorded."}</dd>
          </div>
        </dl>}
        <form method="dialog" className={styles.dialogFooter}>
          <button type="submit" className="admin-button admin-button-secondary">Close</button>
        </form>
      </dialog>
    </div>
  );
}
