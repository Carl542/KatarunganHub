import { Router } from "express";
import { createHash } from "node:crypto";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { logAudit } from "../lib/auditLog.js";
import { configuredSmsProvider, philippineMobile, submitTestSms, verifySmsProvider } from "../lib/settingsGateway.js";

const router = Router();
const PUBLIC_KEYS = [
  "barangay_name",
  "barangay_address",
  "barangay_contact",
  "municipality",
  "province",
  "official_email",
  "office_hours",
  "default_venue",
  "case_prefix",
  "current_year",
];
const EDITABLE_FIELDS = {
  barangay_name: ["Barangay name", 120, true],
  barangay_address: ["Complete address", 240, true],
  barangay_contact: ["Official contact number", 40, false],
  municipality: ["Municipality or city", 120, true],
  province: ["Province", 120, true],
  official_email: ["Official email", 254, false],
  office_hours: ["Office hours", 120, false],
  default_venue: ["Preferred hearing venue", 160, false],
};
const recentTestRequests = new Map();
const duplicateWindowMs = 60000;

function readChanges(body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length) {
    throw new Error("Provide at least one editable setting.");
  }
  return Object.entries(body).map(([key, value]) => {
    if (!Object.hasOwn(EDITABLE_FIELDS, key)) throw new Error("Only editable settings may be changed.");
    const [label, max, required] = EDITABLE_FIELDS[key];
    const text = typeof value === "string" ? value.trim() : null;
    if (text === null || text.length > max || /[<>\u0000-\u001f\u007f]/.test(text) || (required && !/\p{L}/u.test(text))) {
      throw new Error(`Enter a valid ${label.toLowerCase()} (up to ${max} characters).`);
    }
    if (key === "official_email" && text && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) {
      throw new Error("Enter a valid official email address.");
    }
    if (key === "barangay_contact" && text && (!/^\+?[\d(). -]+$/.test(text) || !/^\d{7,15}$/.test(text.replace(/\D/g, "")))) {
      throw new Error("Enter an official contact number with 7 to 15 digits.");
    }
    return { key, value: text };
  });
}

// Public — no requireAuth. Used by the login/track pages and dashboard
// header, which citizens and anonymous visitors also see.
router.get("/public", async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("system_settings").select("*");

  if (error) return res.status(500).json({ error: error.message });

  const flat = {};
  for (const row of data) {
    if (PUBLIC_KEYS.includes(row.key)) flat[row.key] = row.value;
  }
  res.json(flat);
});

router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("system_settings").select("*");

  if (error) return res.status(500).json({ error: error.message });

  const flat = {};
  for (const row of data) {
    if (PUBLIC_KEYS.includes(row.key) || row.key === "seal_url") flat[row.key] = row.value;
  }
  res.json(flat);
});

router.patch("/", requireAuth, requireRole("admin"), async (req, res) => {
  let rows;
  try { rows = readChanges(req.body); }
  catch (error) { return res.status(400).json({ error: error.message }); }

  const supabase = getSupabaseClient();
  const { error } = await supabase.from("system_settings").upsert(rows);

  if (error) return res.status(500).json({ error: "Could not save system settings." });
  const auditLogged = await logAudit({ actorId: req.user.id, action: "Updated settings", module: "Settings", complaintId: null });
  return res.json({ updated: rows.map((row) => row.key), values: Object.fromEntries(rows.map(({ key, value }) => [key, value])), auditLogged });
});

router.get("/sms-gateway", requireAuth, requireRole("admin"), (req, res) => {
  res.set("Cache-Control", "no-store");
  const provider = configuredSmsProvider();
  return res.json({ provider, state: provider ? "configured" : "unavailable" });
});

router.post("/sms-gateway/verify", requireAuth, requireRole("admin"), async (req, res) => {
  const provider = configuredSmsProvider();
  if (!provider) return res.status(503).json({ error: "No SMS gateway configured." });
  try {
    if (await verifySmsProvider(provider)) return res.json({ provider, state: "verified" });
  } catch {
    // The provider request may fail without returning a usable response.
  }
  return res.status(502).json({ error: "The server could not verify access to the configured SMS gateway." });
});

router.post("/test-sms", requireAuth, requireRole("admin"), async (req, res) => {
  const { phoneNumber, message, confirmed } = req.body ?? {};
  if (confirmed !== true) return res.status(400).json({ error: "Confirm sending the test SMS." });
  const number = philippineMobile(phoneNumber);
  if (!number) return res.status(400).json({ error: "Enter a valid Philippine mobile number." });
  if (typeof message !== "string" || !message.trim() || message.trim().length > 160) {
    return res.status(400).json({ error: "Enter a test message of 1 to 160 characters." });
  }
  const provider = configuredSmsProvider();
  if (!provider) return res.status(503).json({ error: "No SMS gateway configured." });
  const text = message.trim();
  const key = createHash("sha256").update(JSON.stringify([provider, number, text])).digest("hex");
  const now = Date.now();
  for (const [entry, expires] of recentTestRequests) if (expires <= now) recentTestRequests.delete(entry);
  if (recentTestRequests.has(key)) return res.status(409).json({ error: "This test was already requested in the last minute." });
  recentTestRequests.set(key, now + duplicateWindowMs);
  try {
    if (await submitTestSms(provider, number, text)) {
      await logAudit({ actorId: req.user.id, action: "Submitted test SMS", module: "Settings", complaintId: null });
      return res.json({ accepted: true, provider });
    }
  } catch {
    // A missing response leaves submission unconfirmed.
  }
  return res.status(502).json({ error: "The SMS gateway did not confirm acceptance. Check the provider before trying again." });
});

export default router;
