import Icon from "@/components/Icon";
import { manilaDateTime } from "../caseDate";
import styles from "../SecretaryCaseDetails.module.css";

const notRecorded = "Not recorded";

export default function SecretaryLuponOverview({ caseData, stage }) {
  const fields = [
    ["Case Reference", caseData.reference_number],
    ["Case Type", caseData.type],
    ["Date Filed (Asia/Manila)", manilaDateTime(caseData.filed_at)],
    ["Category", caseData.category?.name],
    ["Priority", caseData.priority?.name],
    ["Current Stage", stage],
  ];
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
      </div>
    </section>
  </div>;
}
