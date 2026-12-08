import { expect, it } from "vitest";
import { punongCaseGroup, summarizeSecretaryCases } from "./secretaryCaseSummary";

it("reconciles Punong status groups and uses Manila dates for supported mediation deadlines", () => {
  const now = new Date("2026-12-13T02:00:00Z");
  const mediation = {
    id: "mediation",
    type: "Lupon",
    status: "Under Mediation",
    workflow_stage: "Punong Barangay mediation",
    filed_at: "2026-11-30T16:00:00Z",
    hearings: [{
      type: "Punong Barangay mediation",
      status: "Scheduled",
      scheduled_at: "2026-11-30T17:00:00Z",
      attendance: [{
        complaint_id: "mediation",
        created_at: "2026-11-30T18:00:00Z",
        complainant_attendance: "Present",
        respondent_attendance: "Present",
      }],
    }],
  };
  const cases = [
    mediation,
    { ...mediation, id: "no-evidence", hearings: [] },
    { ...mediation, id: "conciliation", workflow_stage: "Pangkat conciliation" },
    { ...mediation, id: "closed", status: "Closed" },
    { type: "Non-Lupon", status: "Referred To Court" },
    { type: "Pending classification", status: "New" },
    { type: "Lupon", status: "Unknown status" },
  ];
  const summary = summarizeSecretaryCases(cases, now, punongCaseGroup);
  expect(summary.total).toBe(7);
  expect(summary.counts).toEqual({ new: 1, ongoing: 4, closed: 1, unclassified: 1 });
  expect(summary.byStatus["Referred To Court"]).toBe(1);
  expect(summary.perMonth.at(-1)).toMatchObject({ key: "2026-12", count: 4 });
  expect(summary.attention).toMatchObject([{ id: "mediation", daysLeft: 3, deadline: "2026-12-15T16:00:00.000Z" }]);
});
