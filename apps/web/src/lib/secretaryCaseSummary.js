export const SECRETARY_CASES_API = "/complaints/secretary-dashboard";
export const PUNONG_CASES_API = "/complaints/punong-dashboard";
export const SECRETARY_CASE_FILTERS = {
  all: "All Statuses", new: "New Cases", ongoing: "Ongoing Cases", closed: "Closed Cases", unclassified: "Unclassified cases",
};

const ongoingStatuses = new Set(["Active", "Under Mediation", "Under Conciliation", "Settled", "Settlement monitoring", "Proper disposition"]);

export function secretaryCaseGroup(status) {
  if (status === "New") return "new";
  if (status === "Closed") return "closed";
  return ongoingStatuses.has(status) ? "ongoing" : "unclassified";
}

export function punongCaseGroup({ type, status }) {
  if (type === "Non-Lupon" && status?.trim().toLowerCase() === "referred to court") return "ongoing";
  return secretaryCaseGroup(status);
}

const dayMs = 86400000;
const manilaOffset = 8 * 60 * 60 * 1000;
const manilaDay = (date) => Math.floor((new Date(date).getTime() + manilaOffset) / dayMs);
const monthLabel = new Intl.DateTimeFormat("en-PH", { month: "short", timeZone: "UTC" });
const MEDIATION_STAGE = "Punong Barangay mediation";

function firstRecordedMediation(caseRecord, now) {
  const hearings = (caseRecord.hearings || [])
    .filter((hearing) => hearing.type === MEDIATION_STAGE
      && ["Scheduled", "Completed"].includes(hearing.status) && new Date(hearing.scheduled_at) <= now)
    .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at));
  for (const hearing of hearings) {
    const scheduled = new Date(hearing.scheduled_at);
    const attendance = (hearing.attendance || []).filter((entry) => {
      const recorded = new Date(entry.created_at);
      return entry.complaint_id === caseRecord.id && recorded >= scheduled && recorded <= now;
    });
    if (!attendance.length) return null;
    if (attendance.every((entry) => entry.complainant_attendance === "Present" && entry.respondent_attendance === "Present")) {
      return hearing.scheduled_at;
    }
    if (!attendance.every((entry) => entry.complainant_attendance === "Absent" || entry.respondent_attendance === "Absent")) return null;
  }
  return null;
}

export function summarizeSecretaryCases(cases, now = new Date(), caseGroup = ({ status }) => secretaryCaseGroup(status)) {
  const counts = { new: 0, ongoing: 0, closed: 0, unclassified: 0 };
  const byStatus = Object.create(null);
  const manilaNow = new Date(now.getTime() + manilaOffset);
  const months = Array.from({ length: 6 }, (_, index) => {
    const stamp = new Date(Date.UTC(manilaNow.getUTCFullYear(), manilaNow.getUTCMonth() - 5 + index, 1));
    return { key: stamp.toISOString().slice(0, 7), label: monthLabel.format(stamp), count: 0 };
  });
  const monthsByKey = new Map(months.map((month) => [month.key, month]));
  const hearings = [];
  const attention = [];
  for (const record of cases) {
    const group = caseGroup(record);
    counts[group]++;
    const status = record.status || "Status missing";
    byStatus[status] = (byStatus[status] || 0) + 1;
    const filing = Date.parse(record.filed_at);
    if (Number.isFinite(filing) && filing <= now.getTime()) {
      const month = monthsByKey.get(new Date(filing + manilaOffset).toISOString().slice(0, 7));
      if (month) month.count++;
    }
    if (group === "closed" || group === "unclassified" || record.workflow_stage === "Closed") continue;
    for (const hearing of record.hearings || []) {
      if (hearing.status === "Scheduled" && new Date(hearing.scheduled_at) >= now) {
        hearings.push({ ...hearing, complaint_id: record.id, reference_number: record.reference_number });
      }
    }
    if (group !== "ongoing" || record.type !== "Lupon" || record.workflow_stage !== MEDIATION_STAGE) continue;
    const meeting = firstRecordedMediation(record, now);
    if (!meeting) continue;
    // RA 7160 §410(b): fifteen days from the first meeting of the parties.
    const deadlineDay = manilaDay(meeting) + 15;
    const daysLeft = deadlineDay - manilaDay(now);
    if (daysLeft <= 5) attention.push({ ...record, daysLeft, deadline: new Date(deadlineDay * dayMs - manilaOffset).toISOString() });
  }
  return {
    total: cases.length, counts, byStatus, perMonth: months,
    recentCases: [...cases].sort((a, b) => new Date(b.filed_at) - new Date(a.filed_at)).slice(0, 5),
    upcoming: hearings.sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)).slice(0, 5),
    attention: attention.sort((a, b) => a.daysLeft - b.daysLeft).slice(0, 5),
  };
}
