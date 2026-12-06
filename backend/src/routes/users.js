import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { logAudit } from "../lib/auditLog.js";
import { generateTempPassword } from "../lib/tempPassword.js";

const router = Router();
const RESIDENT_ROLES = ["complainant", "respondent"];
const ACCOUNT_ROLES = ["admin", "punong", "secretary", "lupon", ...RESIDENT_ROLES];
const ACCOUNT_STATUSES = ["Active", "Inactive"];

function fallbackEmail(fullName, phoneNumber) {
  const slug = (phoneNumber || fullName || "resident").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `${slug}.${Date.now()}@resident.katarunganhub.local`;
}

router.get("/", requireAuth, requireRole("admin"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { data: profiles, error } = await supabase.from("profiles").select("*").order("full_name", { ascending: true });

  if (error) return res.status(500).json({ error: error.message });

  const emails = new Map();
  const perPage = 200;
  for (let page = 1; profiles.length > 0; page += 1) {
    const { data, error: authError } = await supabase.auth.admin.listUsers({ page, perPage });
    if (authError) return res.status(502).json({ error: "Could not load account login identifiers" });
    for (const user of data.users) emails.set(user.id, user.email);
    if (data.users.length < perPage) break;
  }

  res.json(profiles.map((profile) => ({
    ...profile,
    email: emails.get(profile.id) || profile.email || null,
  })));
});

router.get(
  "/lookup",
  requireAuth,
  requireRole("admin", "punong", "secretary", "lupon"),
  async (req, res) => {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .order("full_name", { ascending: true });

    if (error) return res.status(500).json({ error: error.message });
    res.json(data);
  }
);

router.post("/", requireAuth, requireRole("admin", "secretary"), async (req, res) => {
  const { fullName, email, phoneNumber, role, address, idType, idNumber } = req.body;

  if (req.user.role === "secretary" && !RESIDENT_ROLES.includes(role)) {
    return res.status(403).json({ error: "Secretary can only register complainant or respondent accounts" });
  }

  const supabase = getSupabaseClient();
  if (typeof fullName !== "string" || !fullName.trim() || !ACCOUNT_ROLES.includes(role)
    || (email != null && typeof email !== "string")
    || (phoneNumber != null && typeof phoneNumber !== "string")) {
    return res.status(400).json({ error: "Invalid account information" });
  }

  const finalEmail = email || fallbackEmail(fullName, phoneNumber);
  const tempPassword = generateTempPassword();

  const { data: authData, error: authError } = await supabase.auth.admin.createUser({
    email: finalEmail,
    password: tempPassword,
    email_confirm: true,
  });
  if (authError && req.user.role === "secretary" && ["email_exists", "user_already_exists"].includes(authError.code)) {
    return res.status(409).json({ error: "An account already uses that email. Select the existing resident if it belongs to this party." });
  }
  if (authError) return res.status(400).json({ error: authError.message });

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .insert({
      id: authData.user.id,
      full_name: fullName,
      role,
      phone_number: phoneNumber || null,
      address: address || null,
      id_type: idType || null,
      id_number: idNumber || null,
    })
    .select()
    .single();
  if (profileError) {
    const { error: cleanupError } = await supabase.auth.admin.deleteUser(authData.user.id);
    if (cleanupError) console.error("Failed to clean up user after profile creation error", cleanupError);
    return res.status(500).json({ error: profileError.message });
  }

  res.status(201).json({ ...profile, email: finalEmail, tempPassword });

  logAudit({ actorId: req.user.id, action: `Registered new ${role} account`, module: "User Accounts", complaintId: null });
});

router.post("/:id/reset-password", requireAuth, requireRole("admin", "secretary"), async (req, res) => {
  const supabase = getSupabaseClient();
  if (req.user.role === "secretary") {
    const { data: target, error } = await supabase.from("profiles")
      .select("role, status").eq("id", req.params.id).maybeSingle();
    if (error) return res.status(500).json({ error: error.message });
    if (!target || !RESIDENT_ROLES.includes(target.role) || target.status !== "Active") {
      return res.status(403).json({ error: "Secretary can only reset active resident accounts" });
    }
  }

  const tempPassword = generateTempPassword();

  const { error: authError } = await supabase.auth.admin.updateUserById(req.params.id, {
    password: tempPassword,
  });

  if (authError) return res.status(400).json({ error: authError.message });

  res.json({ success: true, tempPassword });

  logAudit({ actorId: req.user.id, action: "Reset user password", module: "User Accounts", complaintId: null });
});

router.patch("/:id", requireAuth, requireRole("admin"), async (req, res) => {
  const { role, status, phone_number, full_name } = req.body ?? {};
  if ((role !== undefined && !ACCOUNT_ROLES.includes(role))
    || (status !== undefined && !ACCOUNT_STATUSES.includes(status))) {
    return res.status(400).json({ error: "Invalid account role or status" });
  }
  if (req.params.id === req.user.id && ((role && role !== "admin") || status === "Inactive")) {
    return res.status(403).json({ error: "You cannot remove your own administrative access" });
  }
  if ((full_name !== undefined && (typeof full_name !== "string" || !full_name.trim()))
    || (phone_number !== undefined && phone_number !== null && typeof phone_number !== "string")) {
    return res.status(400).json({ error: "A name and valid phone field are required when editing those fields" });
  }

  const updates = {};
  if (role) updates.role = role;
  if (status) updates.status = status;
  if (phone_number !== undefined) updates.phone_number = phone_number?.trim() || null;
  if (full_name !== undefined) updates.full_name = full_name.trim();
  if (!Object.keys(updates).length) return res.status(400).json({ error: "No account changes provided" });

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", req.params.id)
    .select()
    .single();

  if (error?.code === "PT409") return res.status(409).json({ error: error.message });
  if (error?.code === "PGRST116") return res.status(404).json({ error: "Account not found" });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);

  logAudit({ actorId: req.user.id, action: "Updated user account", module: "User Accounts", complaintId: null });
});

export default router;
