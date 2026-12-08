import Icon from "@/components/Icon";
import SecretaryCaseStatus from "@/components/SecretaryCaseStatus";
import { normalizeNonLuponHistoryStage } from "@/lib/nonLuponDisplay";
import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

const notRecorded = "Not recorded";

export default function SecretaryCaseOverview({ caseData, stage, showStatus = false }) {
  const fields = [
    ["Case Reference", caseData.reference_number],
    ["Case Type", caseData.type],
    ["Date Filed (Asia/Manila)", manilaDateTime(caseData.filed_at)],
    ...(showStatus ? [["Status", <SecretaryCaseStatus status={caseData.status} />]] : []),
    ["Category", caseData.category?.name],
    ["Priority", caseData.priority?.name],
    ["Current Stage", stage],
  ];
  const latestReferral = caseData.type === "Non-Lupon" ? (caseData.status_logs || [])
    .filter(({ previous_stage, next_stage, outcome }) => (normalizeNonLuponHistoryStage(next_stage) === "Referred"
      && normalizeNonLuponHistoryStage(previous_stage) !== "Referred")
      || outcome === "Referred to another office" || normalizeNonLuponHistoryStage(outcome) === "Referred")
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))[0] : null;
  const parties = [
    ["Complainant", caseData.complainant?.full_name],
    ["Respondent", caseData.respondent?.full_name],
  ];

  return <div className={styles.overview}>
    <section className={`admin-panel ${styles.card}`} aria-labelledby="case-information-heading">
      <h2 id="case-information-heading" className={styles.overviewHeading}>Case Information</h2>
      <dl className={styles.caseInformation}>
        {fields.map(([label, value]) => <div key={label}>
          <dt>{label}</dt>
          <dd>{value || notRecorded}</dd>
        </div>)}
      </dl>
    </section>

    <section className={`admin-panel ${styles.card}`} aria-labelledby="case-parties-heading">
      <h2 id="case-parties-heading" className={styles.overviewHeading}>Parties Involved</h2>
      <dl className={styles.parties}>
        {parties.map(([label, name]) => <div key={label} className={styles.party}>
          <dt><span className={styles.partyIcon} aria-hidden="true"><Icon name="user" /></span>{label}</dt>
          <dd>{name || notRecorded}</dd>
        </div>)}
      </dl>
    </section>

    <section className={`admin-panel ${styles.card}`} aria-labelledby="complaint-details-heading">
      <h2 id="complaint-details-heading" className={styles.overviewHeading}>Complaint Details</h2>
      <div className={styles.complaintDetails}>
        <div>
          <h3>Complaint Narrative</h3>
          <p className={styles.narrative}>{caseData.narrative?.trim() ? caseData.narrative : notRecorded}</p>
        </div>
        <div>
          <h3>Relief Requested</h3>
          <p className={styles.narrative}>{caseData.relief?.trim() ? caseData.relief : notRecorded}</p>
        </div>
        {latestReferral && <div className={styles.referralNote}>
          <h3>Recorded Referral</h3>
          <p>{latestReferral.outcome || notRecorded}</p>
          <p>{manilaDateTime(latestReferral.created_at)}</p>
          {latestReferral.notes && <p className={styles.narrative}>{latestReferral.notes}</p>}
        </div>}
      </div>
    </section>
  </div>;
}
