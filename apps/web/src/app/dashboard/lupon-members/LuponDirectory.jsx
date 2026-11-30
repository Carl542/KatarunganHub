import Icon from "@/components/Icon";
import styles from "./LuponDirectory.module.css";

const columns = ["Official", "Position / Role", "Term", "Contact", "Availability", "Specialization", "Status"];

export default function LuponDirectory({ officials, total, query, onQueryChange, loading, error, onRetry, initialsFor }) {
  return (
    <div className={styles.directory}>
      <div className={styles.heading}>
        <div>
          <h1 className="font-display text-2xl font-semibold sm:text-3xl">Lupon Directory</h1>
          <p className="mt-1 text-sm text-foreground-muted">View Lupon and Pangkat member records for case coordination and scheduling.</p>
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
              {officials.map(({ id, profile, position, term, contact, availability, skill }) => {
                const name = profile?.full_name || "Unassigned";
                const status = profile?.status || "Unknown";
                return (
                  <tr key={id} role="row">
                    <th scope="row" role="rowheader">
                      <span className={styles.person}><span className={styles.avatar} aria-hidden="true">{initialsFor(name)}</span>{name}</span>
                    </th>
                    {[position, term, contact, availability, skill, status].map((value, index) => (
                      <td key={columns[index + 1]} role="cell">
                        <span className={styles.mobileLabel} aria-hidden="true">{columns[index + 1]}</span>
                        <span className={index === 0 && value ? styles.position : index === 5 ? `${styles.status} ${status === "Active" ? styles.active : ""}` : undefined}>{value || "—"}</span>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
