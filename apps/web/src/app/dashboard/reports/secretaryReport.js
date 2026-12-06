export const SECRETARY_REPORT_BREAKDOWNS = [
  ["Cases by Status", "byStatus"],
  ["Cases by Type", "byType"],
  ["Cases by Category", "byCategory"],
  ["Cases by Priority", "byPriority"],
  ["Cases by Lupon Member", "byLupon"],
  ["Cases by Complainant", "byProponent"],
];

export const reportTimestamp = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", dateStyle: "long", timeStyle: "short",
});
