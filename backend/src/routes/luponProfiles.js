import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { logAudit } from "../lib/auditLog.js";
import { ELIGIBLE_OFFICIAL_ROLES, LUPON_POSITION, membershipStatus, readMembershipFields } from "../lib/luponMembership.js";

const router = Router();
const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
const MANAGERS = ["admin", "punong"];
const manilaYear = new Intl.DateTimeFormat("en-PH", { year: "numeric", timeZone: "Asia/Manila" });
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const membershipFields = "*, profile:profiles!lupon_profiles_profile_id_fkey(full_name, role, status)";

router.get("/", requireAuth, requireRole(...STAFF_ROLES), async (req, res) => {
  const supabase = getSupabaseClient();
  const year = Number(manilaYear.format(new Date()));
  if (req.user.role === "punong") {
    res.set("Cache-Control", "no-store");
    const rows = [];
    const batchSize = 500;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await supabase.from("lupon_profiles").select(membershipFields)
        .order("created_at").order("id").range(offset, offset + batchSize - 1);
      if (error) return res.status(500).json({ error: error.message });
      rows.push(...data.map((record) => ({ ...record, membershipStatus: membershipStatus(record, year) })));
      if (data.length < batchSize) return res.json(rows);
    }
  }
  const { data, error } = await supabase
    .from("lupon_profiles")
    .select(membershipFields)
    .order("created_at", { ascending: true });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map((record) => {
    const status = membershipStatus(record, year);
    if (req.user.role !== "secretary") return { ...record, membershipStatus: status };
    const { id, profile, position, term, contact, availability, skill, conflict_notes } = record;
    return {
      id, profile: profile ? { full_name: profile.full_name } : null,
      position, term, contact, availability, skill, membershipStatus: status,
      hasConflictInfo: Boolean(conflict_notes?.trim()),
    };
  }));
});

router.get("/eligible-officials", requireAuth, requireRole(...MANAGERS), async (req, res) => {
  const { data, error } = await getSupabaseClient().from("profiles")
    .select("id, full_name, role, lupon_profiles()")
    .eq("status", "Active")
    .in("role", ELIGIBLE_OFFICIAL_ROLES)
    .is("lupon_profiles", null)
    .order("full_name");
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.post("/", requireAuth, requireRole(...MANAGERS), async (req, res) => {
  const body = req.body ?? {};
  if (typeof body.profileId !== "string" || !UUID.test(body.profileId)) {
    return res.status(400).json({ error: "Select an eligible barangay official." });
  }
  if (body.position !== undefined && body.position !== LUPON_POSITION) {
    return res.status(400).json({ error: "Pangkat positions belong to individual cases." });
  }
  const { fields, error: validationError } = readMembershipFields(body);
  if (validationError) return res.status(400).json({ error: validationError });
  const supabase = getSupabaseClient();
  const { data: account, error: lookupError } = await supabase.from("profiles")
    .select("role, status").eq("id", body.profileId).maybeSingle();
  if (lookupError) return res.status(500).json({ error: lookupError.message });
  if (!account || account.status !== "Active" || !ELIGIBLE_OFFICIAL_ROLES.includes(account.role)) {
    return res.status(422).json({ error: "Only active eligible barangay officials can be registered." });
  }
  const { data, error } = await supabase
    .from("lupon_profiles")
    .insert({ profile_id: body.profileId, position: LUPON_POSITION, ...fields })
    .select()
    .single();

  if (error?.code === "23505") return res.status(409).json({ error: "This official already has a Lupon profile." });
  if (error?.code === "PT422") return res.status(422).json({ error: error.message });
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);

  logAudit({ actorId: req.user.id, action: "Added Lupon profile", module: "Lupon Profiles", complaintId: null });
});

router.patch("/:id", requireAuth, requireRole(...MANAGERS), async (req, res) => {
  const body = req.body ?? {};
  if (body.profileId !== undefined || body.position !== undefined) {
    return res.status(400).json({ error: "The linked official and membership position cannot be changed." });
  }
  const { fields, error: validationError } = readMembershipFields(body);
  if (validationError) return res.status(400).json({ error: validationError });
  if (!Object.keys(fields).length) return res.status(400).json({ error: "No membership details provided." });

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("lupon_profiles")
    .update(fields)
    .eq("id", req.params.id)
    .select()
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: "Lupon profile not found." });
  res.json(data);

  logAudit({ actorId: req.user.id, action: "Updated Lupon profile", module: "Lupon Profiles", complaintId: null });
});

router.delete("/:id", requireAuth, requireRole(...MANAGERS), async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.from("lupon_profiles").delete().eq("id", req.params.id).select("id").maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: "Lupon profile not found." });
  res.status(204).send();

  logAudit({ actorId: req.user.id, action: "Removed Lupon profile", module: "Lupon Profiles", complaintId: null });
});

export default router;
