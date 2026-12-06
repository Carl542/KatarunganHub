import { useRef, useState } from "react";
import Icon from "@/components/Icon";
import styles from "./LuponDirectory.module.css";

const columns = ["Full Name", "Membership Role", "Term", "Contact", "Availability", "Specialization", "Status", "Actions"];

function membershipFields(official) {
  return [official.term, official.contact, official.availability, official.skill];
}

function MembershipStatus({ official }) {
  const value = official.membershipStatus || "Status unavailable";
  return <span className={`${styles.status} ${value === "Active" ? styles.active : ""}`}>{value}</span>;
}

export default function LuponDirectory({ officials, total, query, onQueryChange, loading, error, onRetry, initialsFor }) {
  const dialog = useRef(null);
  const viewButton = useRef(null);
  const closeIcon = useRef(null);
  const closeButton = useRef(null);
  const [selected, setSelected] = useState(null);

  function openProfile(official, button) {
    viewButton.current = button;
    setSelected(official);
    dialog.current.showModal();
    closeIcon.current?.focus();
  }

  function keepFocus(event) {
    if (event.key !== "Tab") return;
    const edge = event.shiftKey ? closeIcon.current : closeButton.current;
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? closeButton.current : closeIcon.current)?.focus();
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

      <section className={`admin-panel ${styles.panel}`} aria-labelledby="lupon-directory-members" aria-busy={loading}>
        <div className={styles.heading}>
          <h2 id="lupon-directory-members" className="font-display text-xl font-semibold">Lupon Members</h2>
          {!loading && !error && <p className="text-sm text-foreground-muted" role="status">
            {officials.length === total ? total : `${officials.length} of ${total}`} {total === 1 ? "member" : "members"}
          </p>}
        </div>
        {loading ? <p className={styles.message} role="status">Loading Lupon members…</p> : error ? (
          <div className={styles.message}>
            <p role="alert">Unable to load the directory.</p>
            <button type="button" onClick={onRetry} className="admin-button admin-button-secondary mt-2">Retry</button>
          </div>
        ) : officials.length === 0 ? (
          <p className={styles.message}>{total === 0 ? "No Lupon members have been registered." : "No Lupon members match your search."}</p>
        ) : (
          <table className={styles.table} role="table" aria-labelledby="lupon-directory-members">
            <thead role="rowgroup"><tr role="row">{columns.map((column) => <th key={column} scope="col" role="columnheader">{column}</th>)}</tr></thead>
            <tbody role="rowgroup">
              {officials.map((official) => {
                const name = official.profile?.full_name || "Unlinked account";
                return (
                  <tr key={official.id} role="row">
                    <th scope="row" role="rowheader">
                      <span className={styles.person}><span className={styles.avatar} aria-hidden="true">{initialsFor(name)}</span>{name}</span>
                    </th>
                    <td role="cell">
                      <span className={styles.mobileLabel} aria-hidden="true">Membership Role</span>
                      <span className={styles.position}>Lupon Member</span>
                    </td>
                    {membershipFields(official).map((value, index) => (
                      <td key={columns[index + 2]} role="cell">
                        <span className={styles.mobileLabel} aria-hidden="true">{columns[index + 2]}</span>
                        {value?.trim() || "Not recorded"}
                      </td>
                    ))}
                    <td role="cell">
                      <span className={styles.mobileLabel} aria-hidden="true">Status</span>
                      <MembershipStatus official={official} />
                    </td>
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
      <dialog ref={dialog} className={styles.profileDialog} aria-labelledby="lupon-member-profile-title"
        onKeyDown={keepFocus} onClose={() => { setSelected(null); viewButton.current?.focus(); }}>
        <header className={styles.dialogHeading}>
          <h2 id="lupon-member-profile-title" className="font-display text-xl font-semibold">Lupon Member Profile</h2>
          <button type="button" ref={closeIcon} className="admin-button admin-button-secondary"
            aria-label="Close profile" onClick={() => dialog.current.close()}>
            <Icon name="close" aria-hidden="true" />
          </button>
        </header>
        {selected && <>
          <div className={styles.profileIdentity}>
            <span className={`${styles.avatar} ${styles.profileAvatar}`} aria-hidden="true">{initialsFor(selected.profile?.full_name || "") || "?"}</span>
            <div>
              <p className={styles.profileName}>{selected.profile?.full_name || "Unlinked account"}</p>
              <p className="text-sm text-foreground-muted">Lupon Member</p>
            </div>
            <MembershipStatus official={selected} />
          </div>
          <dl className={styles.profileFields}>
            {membershipFields(selected).map((value, index) => (
              <div key={columns[index + 2]}>
                <dt>{columns[index + 2]}</dt>
                <dd>{value?.trim() || "Not recorded"}</dd>
              </div>
            ))}
            {selected.position?.trim() && selected.position.trim() !== "Lupon Member" && <div className={styles.previousPosition}>
              <dt>Previous Position</dt>
              <dd>{selected.position}</dd>
            </div>}
            <div className={styles.conflict}>
              <dt>Conflict of interest</dt>
              <dd>{selected.hasConflictInfo ? "Conflict-of-interest information is on file." : "No conflict-of-interest information is recorded."}</dd>
            </div>
          </dl>
        </>}
        <form method="dialog" className={styles.dialogFooter}>
          <button type="submit" ref={closeButton} className="admin-button admin-button-secondary">Close</button>
        </form>
      </dialog>
    </div>
  );
}
