const hearingNotificationFormat = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila",
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

export function formatHearingNotificationDate(value) {
  return hearingNotificationFormat.format(new Date(value));
}
