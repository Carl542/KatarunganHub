import styles from "./SecretaryCaseStatus.module.css";

const statusStyles = {
  New: styles.new,
  Active: styles.active,
  "Under Mediation": styles.mediation,
  "Under Conciliation": styles.conciliation,
  Settled: styles.closed,
  Closed: styles.closed,
  "Settlement monitoring": styles.neutral,
  "Proper disposition": styles.active,
};

export default function SecretaryCaseStatus({ status }) {
  const tone = Object.hasOwn(statusStyles, status) ? statusStyles[status] : styles.neutral;
  return <span className={`${styles.badge} ${tone}`}>{status || "Status missing"}</span>;
}
