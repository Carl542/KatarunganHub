import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireCaseAccess, requirePangkatOfficer } from "../middleware/caseAccess.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { notify } from "../lib/notify.js";
import { formatHearingNotificationDate } from "../lib/notificationDate.js";
import { logAudit } from "../lib/auditLog.js";
import { isPangkatHearing, latestFormation, luponScheduleTypes, PANGKAT_SCHEDULING_STAGES, punongScheduleTypes, UUID, validCalendarDate } from "../lib/luponCaseRules.js";

const router = Router({ mergeParams: true });
const STAFF_ROLES = ["punong", "secretary", "lupon"];
const inProgress = new Set();

router.post("/", requireAuth, requireRole(...STAFF_ROLES), requireCaseAccess, requirePangkatOfficer("chairperson", PANGKAT_SCHEDULING_STAGES), async (req, res) => {
  const supabase = getSupabaseClient();
  const { type, scheduledAt, venue, facilitatorId } = req.body ?? {};
  const lupon = req.complaint.type === "Lupon";
  const punong = req.user.role === "punong";
  if (req.user.role === "secretary" && ["Non-Lupon", "Pending classification"].includes(req.complaint.type)) {
    return res.status(409).json({ error: "The Secretary can schedule hearings only for eligible Lupon cases." });
  }
  if (req.user.role === "lupon" && !isPangkatHearing(type)) {
    return res.status(403).json({ error: "Only Pangkat hearings can be scheduled here." });
  }
  let slot;
  if (lupon || punong) {
    if (!(punong ? punongScheduleTypes(req.complaint) : luponScheduleTypes(req.complaint)).includes(type)) {
      return res.status(409).json({ error: "This hearing type is unavailable at the current stage." });
    }
    if (typeof venue !== "string" || !venue.trim() || venue.trim().length > 180 || /[\x00-\x1f]/.test(venue)
      || typeof scheduledAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(scheduledAt)
      || !validCalendarDate(scheduledAt.slice(0, 10)) || !Number.isFinite(Date.parse(scheduledAt)) || Date.parse(scheduledAt) <= Date.now()
      || (facilitatorId && (typeof facilitatorId !== "string" || !UUID.test(facilitatorId)))) {
      return res.status(400).json({ error: "Enter a valid future hearing date and time, venue, and optional facilitator." });
    }
    slot = new Date(scheduledAt).toISOString();
    if (inProgress.has(slot)) return res.status(409).json({ error: "A hearing for this time is being saved. Check the schedule before retrying." });
    inProgress.add(slot);
  }

  let data;
  try {
    if (lupon || punong) {
      const formation = lupon && isPangkatHearing(type) ? await latestFormation(supabase, req.complaint.id) : null;
      if (lupon && isPangkatHearing(type) && !formation) return res.status(409).json({ error: "Record the Pangkat formation first." });
      if (facilitatorId) {
        const { data: facilitator, error: lookupError } = await supabase.from("profiles")
          .select("role,status").eq("id", facilitatorId).maybeSingle();
        if (lookupError) throw lookupError;
        const allowed = facilitator?.status === "Active" && STAFF_ROLES.includes(facilitator.role)
          && (type !== "Punong Barangay mediation" || facilitator.role === "punong")
          && (!formation || [formation.chairperson_id, formation.secretary_id, formation.member_id].includes(facilitatorId));
        if (!allowed) return res.status(400).json({ error: "Select an active facilitator eligible for this hearing." });
      }
      const { data: existing, error: conflictError } = await supabase.from("mediation_schedules")
        .select("complaint_id,venue,facilitator_id").eq("scheduled_at", slot).eq("status", "Scheduled");
      if (conflictError) throw conflictError;
      if (existing.some((row) => row.complaint_id === req.complaint.id
        || row.venue?.trim().toLowerCase() === venue.trim().toLowerCase()
        || (facilitatorId && row.facilitator_id === facilitatorId))) {
        return res.status(409).json({ error: "The case, venue, or facilitator already has a hearing at this time." });
      }
    }
    const inserted = await supabase.from("mediation_schedules").insert({
      complaint_id: req.params.complaintId, type, scheduled_at: slot || scheduledAt,
      venue: slot ? venue.trim() : venue, facilitator_id: facilitatorId || null, status: "Scheduled",
    }).select().single();
    if (inserted.error) throw inserted.error;
    data = inserted.data;
  } catch {
    return res.status(500).json({ error: "Could not save the hearing schedule." });
  } finally {
    if (slot) inProgress.delete(slot);
  }

  res.status(201).json(data);

  logAudit({ actorId: req.user.id, action: "Added schedule", module: "Scheduling", complaintId: req.params.complaintId });

  try {
    const { data: complaint } = await supabase
      .from("complaints")
      .select("complainant_id, respondent_id, reference_number")
      .eq("id", req.params.complaintId)
      .single();

    if (complaint) {
      const formattedDate = formatHearingNotificationDate(data.scheduled_at || scheduledAt);
      const message = `A ${type} is scheduled for ${formattedDate} at ${venue} (case ${complaint.reference_number}).`;
      notify({ recipientId: complaint.complainant_id, complaintId: req.params.complaintId, message });
      notify({ recipientId: complaint.respondent_id, complaintId: req.params.complaintId, message });
    }
  } catch (err) {
    console.error("Failed to notify parties of new schedule:", err.message);
  }
});

router.get("/", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("mediation_schedules")
    .select("*, facilitator:profiles!facilitator_id(full_name)")
    .eq("complaint_id", req.params.complaintId)
    .order("scheduled_at", { ascending: true });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

export default router;
