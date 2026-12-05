import { getSupabaseClient } from "./supabaseClient.js";
import { semaphoreSubmissionStatus } from "./notificationDelivery.js";

const SEMAPHORE_API_URL = "https://api.semaphore.co/api/v4/messages";

// Formats Philippine mobile numbers into local 11-digit format (09XXXXXXXXX) preferred by local carrier SIMs
function formatPhNumber(num) {
  if (!num) return "";
  let clean = num.replace(/[^\d+]/g, "");
  if (clean.startsWith("+639")) {
    clean = "09" + clean.slice(4);
  } else if (clean.startsWith("639")) {
    clean = "09" + clean.slice(3);
  }
  return clean;
}

// Writes a queued notification record, then sends through Textbee.dev or Semaphore
// if configured, recording the submission result in the existing status field.
export async function notify({ recipientId, complaintId, message, channel = "SMS" }) {
  if (!recipientId) return;

  const supabase = getSupabaseClient();
  try {
    const { data: record } = await supabase
      .from("notifications")
      .insert({
        recipient_id: recipientId,
        complaint_id: complaintId,
        message,
        channel,
        status: "Queued",
      })
      .select()
      .single();

    if (channel === "SMS") {
      if (process.env.TEXTBEE_API_KEY && process.env.TEXTBEE_DEVICE_ID) {
        await sendTextbeeSms(supabase, record.id, recipientId, message);
      } else if (process.env.SEMAPHORE_API_KEY) {
        await sendSemaphoreSms(supabase, record.id, recipientId, message);
      }
    }
  } catch (err) {
    console.error("notify() failed:", err.message);
  }
}

async function sendTextbeeSms(supabase, notificationId, recipientId, message) {
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("phone_number")
      .eq("id", recipientId)
      .single();

    if (!profile?.phone_number) {
      await supabase.from("notifications").update({ status: "Failed" }).eq("id", notificationId);
      return;
    }

    const formattedNumber = formatPhNumber(profile.phone_number);
    const deviceId = process.env.TEXTBEE_DEVICE_ID;
    const apiKey = process.env.TEXTBEE_API_KEY;

    const url = `https://api.textbee.dev/api/v1/gateway/devices/${deviceId}/send-sms`;

    const payload = {
      recipients: [formattedNumber],
      message: message,
    };

    if (process.env.TEXTBEE_SIM_SLOT) {
      const parsed = parseInt(process.env.TEXTBEE_SIM_SLOT, 10);
      payload.sim = isNaN(parsed) ? process.env.TEXTBEE_SIM_SLOT : parsed;
    }

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    await supabase
      .from("notifications")
      .update({ status: response.ok ? "Submitted" : "Failed" })
      .eq("id", notificationId);
  } catch (err) {
    console.error("sendTextbeeSms() failed:", err.message);
    await supabase.from("notifications").update({ status: "Unverified" }).eq("id", notificationId);
  }
}

async function sendSemaphoreSms(supabase, notificationId, recipientId, message) {
  try {
    const { data: profile } = await supabase
      .from("profiles")
      .select("phone_number")
      .eq("id", recipientId)
      .single();

    if (!profile?.phone_number) {
      await supabase.from("notifications").update({ status: "Failed" }).eq("id", notificationId);
      return;
    }

    const body = new URLSearchParams({
      apikey: process.env.SEMAPHORE_API_KEY,
      number: profile.phone_number,
      message,
    });
    if (process.env.SEMAPHORE_SENDER_NAME) body.set("sendername", process.env.SEMAPHORE_SENDER_NAME);

    const response = await fetch(SEMAPHORE_API_URL, { method: "POST", body });

    const status = response.ok
      ? semaphoreSubmissionStatus(await response.json().catch(() => null))
      : "Failed";
    await supabase
      .from("notifications")
      .update({ status })
      .eq("id", notificationId);
  } catch (err) {
    console.error("sendSemaphoreSms() failed:", err.message);
    await supabase.from("notifications").update({ status: "Unverified" }).eq("id", notificationId);
  }
}
