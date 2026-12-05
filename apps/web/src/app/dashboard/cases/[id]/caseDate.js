const dateTime = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Manila",
});

export function manilaDateTime(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Not recorded";
  return dateTime.format(new Date(value));
}
