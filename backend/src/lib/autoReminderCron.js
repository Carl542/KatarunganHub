import { processHearingReminders } from "./hearingReminders.js";

export async function runAutomated24HourReminders() {
  try {
    const { processed, errors } = await processHearingReminders({ automatic: true });
    if (processed || errors) console.log(`[AutoSMS Cron] Processed ${processed} hearings; ${errors} could not be claimed.`);
    return processed;
  } catch {
    console.error("[AutoSMS Cron] Could not process hearing reminders.");
    return 0;
  }
}
