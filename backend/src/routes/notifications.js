import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { describeSmsStatus } from "../lib/notificationDelivery.js";

const router = Router();
const batchSize = 250;

function safeMessage(message) {
  return message
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "[link hidden]")
    .replace(/\b[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+/g, "[email hidden]")
    .replace(/(?<![\p{L}\p{N}])(?:(?:09|63[(). -]*9)(?:[(). -]*\d){9}|\+\d(?:[(). -]*\d){9,14})(?![\p{L}\p{N}])/gu, "[number hidden]")
    .replace(/\b(password|passcode|otp|verification code)\s*(?:[:=]|is)?\s*\S+/gi, "$1 [hidden]")
    .trim();
}

function maskedContact(phone) {
  const digits = phone?.replace(/\D/g, "");
  return digits?.length >= 7 ? `•••• ${digits.slice(-4)}` : null;
}

router.get("/admin", requireAuth, requireRole("admin"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const offset = Number(req.query.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - batchSize) {
    return res.status(400).json({ error: "Invalid notification offset." });
  }

  const { data, error } = await getSupabaseClient()
    .from("notifications")
    .select("id, message, status, created_at, complaint_id, complaint:complaints(reference_number), recipient:profiles!recipient_id(role,phone_number)")
    .ilike("channel", "sms")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + batchSize - 1);
  if (error) return res.status(500).json({ error: "Could not load notifications." });

  const entries = data.map((row) => ({
    id: row.id,
    message: safeMessage(row.message),
    channel: "SMS",
    ...describeSmsStatus(row.status),
    created_at: row.created_at,
    complaint_id: row.complaint_id,
    complaint: row.complaint ? { reference_number: row.complaint.reference_number } : null,
    recipientRole: row.recipient?.role ?? null,
    maskedContact: maskedContact(row.recipient?.phone_number),
  }));
  return res.json({ entries, nextOffset: data.length === batchSize ? offset + batchSize : null });
});

router.get("/", requireAuth, async (req, res) => {
  const supabase = getSupabaseClient();
  let query = supabase.from("notifications").select(req.user.role === "admin"
    ? "id, message, channel, status, created_at, complaint_id, complaint:complaints(reference_number)"
    : "*, complaint:complaints(reference_number)");

  if (["complainant", "respondent"].includes(req.user.role)) {
    query = query.eq("recipient_id", req.user.id);
  }

  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map((row) => ({
    ...row,
    status: ["Submitted", "CarrierSent"].includes(row.status) ? "Sent" : row.status,
    ...(req.user.role === "admin" ? { message: safeMessage(row.message) } : {}),
  })));
});

export default router;
