import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireCaseAccess } from "../middleware/caseAccess.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { logAudit } from "../lib/auditLog.js";
import { activeLuponMembers, manilaDay, UUID, validCalendarDate } from "../lib/luponCaseRules.js";

const router = Router({ mergeParams: true });

function dateAllowed(value, complaint) {
  return validCalendarDate(value) && value <= manilaDay.format(new Date())
    && (!complaint.filed_at || value >= manilaDay.format(new Date(complaint.filed_at)));
}

router.get("/eligible-members", requireAuth, requireRole("punong", "secretary"), requireCaseAccess, async (req, res) => {
  if (req.complaint.type !== "Lupon" || req.complaint.status === "Closed" || req.complaint.workflow_stage !== "Pangkat formation") {
    return res.status(409).json({ error: "Pangkat formation is unavailable at this stage." });
  }
  try {
    const requestedDate = req.query.date;
    if (requestedDate !== undefined && !dateAllowed(requestedDate, req.complaint)) {
      return res.status(400).json({ error: "Enter a formation date from filing through today in Asia/Manila." });
    }
    const year = requestedDate ? Number(requestedDate.slice(0, 4)) : undefined;
    const members = await activeLuponMembers(getSupabaseClient(), year);
    return res.json(members.map((row) => ({ id: row.profile_id, name: row.profile.full_name }))
      .sort((a, b) => a.name.localeCompare(b.name)));
  } catch {
    return res.status(500).json({ error: "Could not load the eligible Lupon roster." });
  }
});

router.post("/", requireAuth, requireRole("punong", "secretary"), requireCaseAccess, async (req, res) => {
  const { formationDate, chairpersonId, secretaryId, memberId, conflictNotes } = req.body ?? {};

  const distinctPeople = new Set([chairpersonId, secretaryId, memberId]);
  if (distinctPeople.size < 3 || [...distinctPeople].some((id) => typeof id !== "string" || !UUID.test(id))) {
    return res.status(400).json({ error: "Chairperson, secretary, and member must be three distinct people" });
  }

  const supabase = getSupabaseClient();
  if (req.complaint.type !== "Lupon" || req.complaint.status === "Closed" || req.complaint.workflow_stage !== "Pangkat formation") {
    return res.status(409).json({ error: "Pangkat formation is unavailable at this stage." });
  }
  if (!dateAllowed(formationDate, req.complaint)) {
    return res.status(400).json({ error: "Enter a formation date from filing through today in Asia/Manila." });
  }
  if (conflictNotes != null && (typeof conflictNotes !== "string" || conflictNotes.length > 1000
    || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(conflictNotes))) {
    return res.status(400).json({ error: "Conflict review notes must be plain text, up to 1,000 characters." });
  }
  try {
    const members = await activeLuponMembers(supabase, Number(formationDate.slice(0, 4)), [...distinctPeople]);
    if (new Set(members.map((row) => row.profile_id)).size !== 3) {
      return res.status(400).json({ error: "Select three eligible members from the active Lupon roster." });
    }
  } catch {
    return res.status(500).json({ error: "Could not verify Lupon membership." });
  }
  const { data, error } = await supabase
    .from("pangkat_formations")
    .insert({
      complaint_id: req.params.complaintId,
      formation_date: formationDate,
      chairperson_id: chairpersonId,
      secretary_id: secretaryId,
      member_id: memberId,
      conflict_notes: conflictNotes?.trim() || null,
      created_by: req.user.id,
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);

  logAudit({
    actorId: req.user.id,
    action: "Recorded Pangkat formation",
    module: "Pangkat",
    complaintId: req.params.complaintId,
  });
});

router.get("/", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("pangkat_formations")
    .select(
      "*, chairperson:profiles!chairperson_id(full_name), secretary:profiles!secretary_id(full_name), member:profiles!member_id(full_name)"
    )
    .eq("complaint_id", req.params.complaintId)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

export default router;
