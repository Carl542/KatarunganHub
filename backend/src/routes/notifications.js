import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { luponCaseIds } from "../middleware/luponAccess.js";
import { describeSmsStatus } from "../lib/notificationDelivery.js";

const router = Router();
const batchSize = 250;

function safeMessage(message) {
  return (typeof message === "string" ? message : "")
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
  const digits = typeof phone === "string" ? phone.replace(/\D/g, "") : "";
  return digits?.length >= 7 ? `•••• ${digits.slice(-4)}` : null;
}

const monitoringFields = "id, message, channel, status, created_at, complaint_id";
const recipientFields = "recipient:profiles!recipient_id(role,phone_number)";

function safeStaffMessage(message) {
  return safeMessage(message)
    .replace(/\b(?:Bearer\s+|(?:api[ _-]?key|access[ _-]?token|refresh[ _-]?token|secret|credential)\s*[:=]\s*)[^\s,;]+/gi, "[credential hidden]")
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+\b/g, "[credential hidden]");
}

function monitoringEntry(row, staffHistory = false) {
  const channel = typeof row.channel === "string" ? row.channel.trim() : "";
  const isSms = channel.toLowerCase() === "sms";
  const evidence = describeSmsStatus(typeof row.status === "string" ? row.status : null);
  const delivery = !staffHistory || isSms ? evidence : {
    status: evidence.status,
    deliveryDetail: "No delivery confirmation was recorded for this channel.",
  };
  return {
    id: row.id,
    message: staffHistory ? safeStaffMessage(row.message) : safeMessage(row.message),
    channel: !staffHistory || isSms ? "SMS" : channel,
    ...delivery,
    created_at: row.created_at,
    complaint_id: row.complaint_id,
    complaint: row.complaint ? { reference_number: row.complaint.reference_number } : null,
    recipientRole: row.recipient?.role ?? null,
    maskedContact: maskedContact(row.recipient?.phone_number),
  };
}

async function monitoring(req, res) {
  res.set("Cache-Control", "no-store");
  const offset = Number(req.query.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - batchSize) {
    return res.status(400).json({ error: "Invalid notification offset." });
  }

  const secretary = req.user.role === "secretary";
  const admin = req.user.role === "admin";
  // Secretary case access covers existing cases. Exclude unlinked and orphaned
  // notifications, including any system-wide or test messages.
  const caseJoin = secretary ? "complaints!inner" : "complaints";
  let query = getSupabaseClient().from("notifications")
    .select(`${monitoringFields}, complaint:${caseJoin}(reference_number), ${recipientFields}`);
  if (admin) query = query.ilike("channel", "sms");

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + batchSize - 1);
  if (error) return res.status(500).json({ error: "Could not load notifications." });

  const scoped = secretary ? data.filter((row) => row.complaint_id && row.complaint) : data;
  return res.json({
    entries: scoped.map((row) => monitoringEntry(row, !admin)),
    nextOffset: data.length === batchSize ? offset + batchSize : null,
  });
}

router.get("/admin", requireAuth, requireRole("admin"), monitoring);
router.get("/secretary", requireAuth, requireRole("secretary"), monitoring);
router.get("/punong", requireAuth, requireRole("punong"), monitoring);

async function luponNotifications(req, res, supabase) {
  res.set("Cache-Control", "no-store");
  try {
    const assigned = new Set(await luponCaseIds(supabase, req.user.id));
    const entries = [];
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await supabase.from("notifications")
        .select(`${monitoringFields}, complaint:complaints(reference_number)`)
        .eq("recipient_id", req.user.id).ilike("channel", "sms")
        .order("created_at", { ascending: false }).order("id", { ascending: false })
        .range(offset, offset + batchSize - 1);
      if (error) throw error;
      for (const row of data) {
        if (row.complaint_id && (!assigned.has(row.complaint_id) || !row.complaint)) continue;
        entries.push({
          id: row.id, message: safeStaffMessage(row.message), channel: "SMS",
          ...describeSmsStatus(row.status), created_at: row.created_at,
          complaint_id: row.complaint_id, complaint: row.complaint ? { reference_number: row.complaint.reference_number } : null,
        });
      }
      if (data.length < batchSize) return res.json(entries);
    }
  } catch {
    return res.status(500).json({ error: "Could not load notifications." });
  }
}

router.get("/", requireAuth, async (req, res) => {
  const supabase = getSupabaseClient();
  if (req.user.role === "lupon") return luponNotifications(req, res, supabase);
  if (req.user.role === "secretary") {
    res.set("Cache-Control", "no-store");
    const { data, error } = await supabase.from("notifications")
      .select(`${monitoringFields}, complaint:complaints!inner(reference_number)`)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    if (error) return res.status(500).json({ error: "Could not load notifications." });
    return res.json(data.filter((row) => row.complaint_id && row.complaint).map((row) => {
      const { id, message, channel, status, created_at, complaint_id, complaint } = monitoringEntry(row, true);
      return { id, message, channel, status: status === "Pending" ? "Queued" : status, created_at, complaint_id, complaint };
    }));
  }
  if (req.user.role === "punong") {
    // Preserve the legacy array response while applying the same privacy boundary.
    res.set("Cache-Control", "no-store");
    const { data, error } = await supabase.from("notifications")
      .select(`${monitoringFields}, complaint:complaints(reference_number)`)
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ error: "Could not load notifications." });
    return res.json(data.map((row) => {
      const { id, message, channel, status, created_at, complaint_id, complaint } = monitoringEntry(row, true);
      return { id, message, channel, status: status === "Pending" ? "Queued" : status, created_at, complaint_id, complaint };
    }));
  }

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
