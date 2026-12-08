import { Router } from "express";
import { createClient } from "@supabase/supabase-js";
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

const ownProfileFields = "full_name, role, phone_number, address";
const ownPortalAccount = [requireAuth, requireRole("secretary", "lupon")];

function ownProfileResponse(res, data, email) {
  if (!data) return res.status(409).json({ error: "Your account is no longer available for this action." });
  const { full_name, role, phone_number, address } = data;
  return res.json({ full_name, role, phone_number, address, email: email ?? null });
}

router.get("/me", ...ownPortalAccount, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { data, error } = await getSupabaseClient().from("profiles").select(ownProfileFields)
    .eq("id", req.user.id).eq("role", req.user.role).eq("status", "Active").maybeSingle();
  if (error) return res.status(500).json({ error: "Could not load your profile." });
  return ownProfileResponse(res, data, req.user.email);
});

router.patch("/me", ...ownPortalAccount, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { phoneNumber } = req.body ?? {};
  if (Object.keys(req.body ?? {}).length !== 1 || typeof phoneNumber !== "string") {
    return res.status(400).json({ error: "Only your contact number can be updated here." });
  }
  const phone = phoneNumber.trim();
  const digits = phone.replace(/\D/g, "");
  if (phone && (phone.length > 32 || !/^\+?[\d(). -]+$/.test(phone) || digits.length < 7 || digits.length > 15)) {
    return res.status(400).json({ error: "Enter a valid contact number or leave it blank." });
  }
  const { data, error } = await getSupabaseClient().from("profiles").update({ phone_number: phone || null })
    .eq("id", req.user.id).eq("role", req.user.role).eq("status", "Active").select(ownProfileFields).maybeSingle();
  if (error) return res.status(500).json({ error: "Could not save your contact number." });
  if (data) await logAudit({ actorId: req.user.id, action: "Updated own contact number", module: "User Accounts", complaintId: null });
  return ownProfileResponse(res, data, req.user.email);
});

router.post("/me/password", ...ownPortalAccount, async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { currentPassword, password } = req.body ?? {};
  if (Object.keys(req.body ?? {}).length !== 2 || typeof currentPassword !== "string" || !currentPassword
      || currentPassword.length > 1024 || typeof password !== "string" || password.length < 6
      || Buffer.byteLength(password, "utf8") > 72 || password === currentPassword) {
    return res.status(400).json({ error: "Enter your current password and a different new password (6 characters minimum, 72 bytes maximum)." });
  }
  if (!req.user.email) return res.status(409).json({ error: "A login email is required to change your password here." });

  // A separate Auth client verifies the current password even when the project
  // does not require current_password on its user update endpoint.
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const verifier = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  let verificationSession = false;
  try {
    const { data, error } = await verifier.auth.signInWithPassword({ email: req.user.email, password: currentPassword });
    verificationSession = Boolean(data?.session);
    if (error?.status === 429) return res.status(429).json({ error: "Too many attempts. Try again later." });
    if (error && error.code !== "invalid_credentials") {
      return res.status(502).json({ error: "Could not verify your current password. Try again." });
    }
    if (error || data.user?.id !== req.user.id || !data.session) {
      return res.status(400).json({ error: "Current password is incorrect." });
    }

    // Retain the browser session as the session performing the password change.
    const response = await fetch(new URL("/auth/v1/user", url), {
      method: "PUT",
      headers: { apikey: key, Authorization: req.get("Authorization"), "Content-Type": "application/json" },
      body: JSON.stringify({ password, current_password: currentPassword }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const { code, error_code: authCode } = await response.json().catch(() => ({}));
      if ((authCode ?? code) === "weak_password") {
        return res.status(400).json({ error: "Choose a stronger password that meets the authentication requirements." });
      }
      if ((authCode ?? code) === "current_password_mismatch") {
        return res.status(400).json({ error: "Current password is incorrect." });
      }
      if (response.status === 429) return res.status(429).json({ error: "Too many attempts. Try again later." });
      if (response.status < 500) return res.status(400).json({ error: "Password change was rejected. Sign in again and retry." });
      return res.status(502).json({ error: "Could not confirm the password change." });
    }
    res.json({ success: true });
  } catch {
    res.status(502).json({ error: "Could not confirm the password change. If the request timed out, check your password before retrying." });
  } finally {
    // Revoke only the temporary verification session.
    if (verificationSession) await verifier.auth.signOut({ scope: "local" }).catch(() => {});
  }
});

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
