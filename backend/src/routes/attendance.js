import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireCaseAccess, requirePangkatOfficer } from "../middleware/caseAccess.js";
import { safeFilename, validateCaseUpload } from "../middleware/caseUpload.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { logAudit } from "../lib/auditLog.js";
import { ATTENDANCE_VALUES, isPangkatHearing, UUID } from "../lib/luponCaseRules.js";

const router = Router({ mergeParams: true });
const STAFF_ROLES = ["punong", "secretary", "lupon"];
const BUCKET = "case-documents";

router.post("/", requireAuth, requireRole(...STAFF_ROLES), requireCaseAccess, requirePangkatOfficer("secretary"), validateCaseUpload, async (req, res) => {
  const { scheduleId, complainantAttendance, respondentAttendance, luponAttendance, result, remarks } =
    req.body ?? {};

  if (req.user.role === "secretary" && req.complaint.type === "Non-Lupon") {
    return res.status(409).json({ error: "Non-Lupon attendance records are read-only for the Secretary." });
  }

  const supabase = getSupabaseClient();
  const requiresSchedule = req.complaint.type === "Lupon";
  if (requiresSchedule || req.user.role === "punong") {
    if (req.complaint.status === "Closed" || req.complaint.workflow_stage === "Closed") {
      return res.status(409).json({ error: "Attendance is read-only for a closed case." });
    }
    if (!ATTENDANCE_VALUES.includes(complainantAttendance) || !ATTENDANCE_VALUES.includes(respondentAttendance)) {
      return res.status(400).json({ error: "Select an attendance status for both parties." });
    }
  }
  if (requiresSchedule || (req.user.role === "punong" && scheduleId)) {
    if (typeof scheduleId !== "string" || !UUID.test(scheduleId)) {
      return res.status(400).json({ error: "Select the applicable hearing schedule." });
    }
    const { data: hearing, error } = await supabase.from("mediation_schedules")
      .select(req.user.role === "lupon" ? "status,scheduled_at,type" : "status,scheduled_at").eq("id", scheduleId).eq("complaint_id", req.complaint.id).maybeSingle();
    if (error) return res.status(500).json({ error: "Could not verify the hearing schedule." });
    if (req.user.role === "lupon" && !isPangkatHearing(hearing?.type)) {
      return res.status(403).json({ error: "Only Pangkat hearing attendance can be recorded here." });
    }
    const start = Date.parse(hearing?.scheduled_at);
    if (!hearing || !["Scheduled", "Completed"].includes(hearing.status) || !Number.isFinite(start) || start > Date.now()) {
      return res.status(400).json({ error: "Select an applicable hearing for this case whose scheduled time has arrived." });
    }
  }
  let attachmentPath = null;
  let originalFilename = null;

  if (req.caseUpload) {
    const { buffer, contentType, storageFilename } = req.caseUpload;
    attachmentPath = `${req.complaint.id}/attendance-${storageFilename}`;
    originalFilename = req.caseUpload.originalFilename;
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(attachmentPath, buffer, { contentType });
    if (uploadError) return res.status(500).json({ error: uploadError.message });
  }

  const baseRecord = {
    complaint_id: req.params.complaintId,
    schedule_id: scheduleId || null,
    complainant_attendance: complainantAttendance || "Present",
    respondent_attendance: respondentAttendance || "Present",
    lupon_attendance: luponAttendance || null,
    result: result || null,
    remarks: remarks || null,
    recorded_by: req.user.id,
  };

  const fullRecord = attachmentPath
    ? { ...baseRecord, attachment_path: attachmentPath, original_filename: originalFilename }
    : baseRecord;

  let { data, error } = await supabase
    .from("attendance_records")
    .insert(fullRecord)
    .select()
    .single();

  // Fallback retry if attachment_path column is missing in legacy schema
  if (req.complaint.type !== "Lupon" && error && error.message?.includes("attachment_path")) {
    const retry = await supabase
      .from("attendance_records")
      .insert(baseRecord)
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (attachmentPath && req.complaint.type === "Lupon") {
      const { error: cleanupError } = await supabase.storage.from(BUCKET).remove([attachmentPath]);
      if (cleanupError) console.error("Could not clean up failed attendance upload:", cleanupError.name);
    }
    return res.status(500).json({ error: "Could not save the attendance record." });
  }
  res.status(201).json(data);

  logAudit({
    actorId: req.user.id,
    action: attachmentPath ? "Recorded attendance with session snapshot" : "Recorded attendance",
    module: "Attendance",
    complaintId: req.params.complaintId,
  });
});

router.get("/:recordId/attachment", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data: record, error } = await supabase
    .from("attendance_records")
    .select("*")
    .eq("id", req.params.recordId)
    .single();

  if (error || !record || record.complaint_id !== req.params.complaintId || !record.attachment_path) {
    return res.status(404).json({ error: "Attachment not found" });
  }

  const { data: downloadData, error: downloadError } = await supabase.storage
    .from(BUCKET)
    .download(record.attachment_path);

  if (downloadError || !downloadData) {
    return res.status(500).json({ error: downloadError?.message || "Failed to download attachment" });
  }

  const buffer = Buffer.from(await downloadData.arrayBuffer());
  res.setHeader("Content-Disposition", `attachment; filename="${safeFilename(record.original_filename, "snapshot")}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buffer);
});

router.get("/", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("attendance_records")
    .select("*")
    .eq("complaint_id", req.params.complaintId)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

export default router;
