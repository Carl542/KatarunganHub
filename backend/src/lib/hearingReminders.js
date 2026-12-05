import { getSupabaseClient } from "./supabaseClient.js";
import { notify } from "./notify.js";
import { configuredSmsProvider } from "./settingsGateway.js";

const dayMs = 86400000;
const manilaOffset = 8 * 60 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  timeZone: "Asia/Manila", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
});

export async function processHearingReminders({ automatic = false } = {}) {
  if (!configuredSmsProvider()) return { processed: 0, errors: 0, unavailable: true };
  const supabase = getSupabaseClient();
  const start = (Math.floor((Date.now() + manilaOffset) / dayMs) + 1) * dayMs - manilaOffset;
  const { data: schedules, error } = await supabase
    .from("mediation_schedules")
    .select("id, type, scheduled_at, venue, complaint_id, complaint:complaints(reference_number, complainant_id, respondent_id)")
    .is("reminder_sent_at", null)
    .eq("status", "Scheduled")
    .gte("scheduled_at", new Date(start).toISOString())
    .lt("scheduled_at", new Date(start + dayMs).toISOString());
  if (error) throw new Error("Could not load hearing reminders.");

  let processed = 0;
  let errors = 0;
  for (const schedule of schedules) {
    const complaint = schedule.complaint;
    const recipients = [...new Set([complaint?.complainant_id, complaint?.respondent_id].filter(Boolean))];
    if (!recipients.length) continue;

    // Claim before sending so the manual action and scheduled job can share one marker.
    const { data: claim, error: claimError } = await supabase
      .from("mediation_schedules")
      .update({ reminder_sent_at: new Date().toISOString() })
      .eq("id", schedule.id)
      .eq("status", "Scheduled")
      .eq("scheduled_at", schedule.scheduled_at)
      .is("reminder_sent_at", null)
      .select("id")
      .maybeSingle();
    if (claimError) { errors++; continue; }
    if (!claim) continue;

    const when = dateFormat.format(new Date(schedule.scheduled_at));
    const message = automatic
      ? `PAHINUMDOM (24 Hours): Adunay ${schedule.type} ugma, ${when} sa ${schedule.venue || "Barangay Hall"} (Ref: ${complaint.reference_number}). Palihug sa pag-abot sa saktong oras.`
      : `Reminder: You have a ${schedule.type} scheduled tomorrow, ${when} at ${schedule.venue} (case ${complaint.reference_number}).`;
    await Promise.all(recipients.map((recipientId) => notify({ recipientId, complaintId: schedule.complaint_id, message })));
    processed++;
  }
  return { processed, errors, unavailable: false };
}
