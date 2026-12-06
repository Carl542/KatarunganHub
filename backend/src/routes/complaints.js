import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { generateReferenceNumber } from "../lib/referenceNumber.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import * as luponWorkflow from "../lib/workflowDefinitions.js";
import * as nonLuponWorkflow from "../lib/nonLuponDefinitions.js";
import { notify } from "../lib/notify.js";
import { logAudit } from "../lib/auditLog.js";
import { luponScheduleTypes, luponTransitionIssue } from "../lib/luponCaseRules.js";

function workflowModuleFor(type) {
  return type === "Non-Lupon" ? nonLuponWorkflow : luponWorkflow;
}

function titleCase(s) {
  return (s || "").replace(/\w\S*/g, (t) => t[0].toUpperCase() + t.slice(1));
}

const router = Router();

// Public — no requireAuth. Registered before the auth-gated routes below.
// A second identifier (last name substring or exact mobile number) is
// required before any party names or case details are returned, so knowing
// only the reference number isn't enough to see who's involved.
router.post("/track", async (req, res) => {
  const { referenceNumber, verify } = req.body;
  if (!referenceNumber || !verify) {
    return res.status(400).json({ error: "Reference number and last name or mobile number are required" });
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("complaints")
    .select(
      "id, reference_number, status, workflow_stage, type, title, filed_at, category:complaint_categories(name), complainant:profiles!complainant_id(full_name, phone_number), respondent:profiles!respondent_id(full_name, phone_number), status_logs:case_status_logs(next_stage, created_at)"
    )
    .eq("reference_number", referenceNumber)
    .single();

  if (error || !data) return res.status(404).json({ error: "Case not found" });

  const verifyValue = verify.trim();
  const verifyLower = verifyValue.toLowerCase();
  const matchesParty = [data.complainant, data.respondent].some((p) => {
    if (!p) return false;
    const nameMatch = p.full_name && p.full_name.toLowerCase().includes(verifyLower);
    const phoneMatch = p.phone_number && p.phone_number === verifyValue;
    return nameMatch || phoneMatch;
  });

  // Same 404 whether the reference number was wrong or the identifier didn't
  // match, so a guesser can't tell which case it was.
  if (!matchesParty) return res.status(404).json({ error: "Case not found" });

  const [{ data: schedules }, { data: notifs }] = await Promise.all([
    supabase
      .from("mediation_schedules")
      .select("type, scheduled_at, venue")
      .eq("complaint_id", data.id)
      .gte("scheduled_at", new Date().toISOString())
      .order("scheduled_at", { ascending: true })
      .limit(1),
    supabase.from("notifications").select("message").eq("complaint_id", data.id).order("created_at", { ascending: false }).limit(1),
  ]);

  const timeline = [
    { label: "Case Encoded", date: data.filed_at },
    ...(data.status_logs || [])
      .slice()
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .map((log) => ({ label: titleCase(log.next_stage), date: log.created_at })),
  ];

  res.json({
    reference_number: data.reference_number,
    status: data.status,
    type: data.type,
    title: data.title,
    filed_at: data.filed_at,
    category: data.category?.name || null,
    complainant_name: data.complainant?.full_name || null,
    respondent_name: data.respondent?.full_name || null,
    assigned_to: data.type === "Non-Lupon" ? "Barangay Office" : "Lupong Tagapamayapa",
    timeline,
    next_schedule: schedules?.[0] || null,
    latest_update: notifs?.[0]?.message || null,
  });
});

router.post("/", requireAuth, requireRole("secretary"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { title, complainantId, respondentId, type, narrative, relief, categoryId, priorityId } = req.body;

  const { count } = await supabase.from("complaints").select("*", { count: "exact", head: true });
  const referenceNumber = generateReferenceNumber((count || 0) + 1);

  const { data, error } = await supabase
    .from("complaints")
    .insert({
      title,
      complainant_id: complainantId || null,
      respondent_id: respondentId || null,
      type,
      narrative,
      relief,
      category_id: categoryId || null,
      priority_id: priorityId || null,
      reference_number: referenceNumber,
      status: "New",
      created_by: req.user.id,
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);

  notify({
    recipientId: data.complainant_id,
    complaintId: data.id,
    message: `Case ${data.reference_number} has been officially recorded.`,
  });
  logAudit({ actorId: req.user.id, action: "Registered case", module: "Cases", complaintId: data.id });
});

router.get("/", requireAuth, requireRole("punong", "secretary", "lupon", "complainant", "respondent"), async (req, res) => {
  const supabase = getSupabaseClient();
  let query = supabase.from("complaints").select("*").order("filed_at", { ascending: false });

  if (["complainant", "respondent"].includes(req.user.role)) {
    query = query.or(`complainant_id.eq.${req.user.id},respondent_id.eq.${req.user.id}`);
  }

  const { data, error } = await query;
  if (error) return res.status(500).json({ error: error.message });
  if (req.user.role === "secretary" && req.query.scheduleOptions === "true") {
    return res.json(data.map((record) => ({
      ...record,
      scheduleTypes: record.type === "Lupon" ? luponScheduleTypes(record) : [],
    })));
  }
  res.json(data);
});

router.get("/secretary-dashboard", requireAuth, requireRole("secretary"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const baseFields = "id, reference_number, title, type, status, workflow_stage, filed_at";
  const hearingFields = "hearings:mediation_schedules(id,type,status,scheduled_at,attendance:attendance_records(complaint_id,complainant_attendance,respondent_attendance,created_at))";
  const fields = req.query.hearings === "true" ? `${baseFields}, ${hearingFields}` : baseFields;
  const supabase = getSupabaseClient();
  const cases = [];
  const batchSize = 500;
  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await supabase.from("complaints").select(fields)
      .order("filed_at", { ascending: false }).order("id", { ascending: false })
      .range(offset, offset + batchSize - 1);
    if (error) return res.status(500).json({ error: "Could not load Secretary case records." });
    cases.push(...data);
    if (data.length < batchSize) return res.json(cases);
  }
});

router.get("/:id", requireAuth, requireRole("punong", "secretary", "lupon", "complainant", "respondent"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("complaints")
    .select(
      "*, creator:profiles!created_by(full_name), complainant:profiles!complainant_id(full_name), respondent:profiles!respondent_id(full_name), category:complaint_categories(name), priority:priority_levels(name), status_logs:case_status_logs(previous_stage, outcome, next_stage, notes, created_at, actor:profiles!authorized_by(full_name))"
    )
    .eq("id", req.params.id)
    .single();

  if (error || !data) return res.status(404).json({ error: "Case not found" });

  const isParty = data.complainant_id === req.user.id || data.respondent_id === req.user.id;
  const isStaff = ["punong", "secretary", "lupon"].includes(req.user.role);
  if (!isStaff && !isParty) return res.status(403).json({ error: "Forbidden" });

  if (req.user.role === "secretary" && ["Lupon", "Non-Lupon"].includes(data.type)) {
    const workflow = workflowModuleFor(data.type);
    const lupon = data.type === "Lupon";
    const stage = lupon ? data.workflow_stage || workflow.STAGES[0] : nonLuponWorkflow.resolveStage(data);
    const outcomes = data.status !== "Closed" && workflow.canActOnStage(stage, req.user.role)
      ? workflow.getAllowedOutcomes(stage).map((outcome) => ({ outcome, nextStage: workflow.getNextStage(stage, outcome) }))
      : [];
    return res.json({ ...data, secretaryWorkflow: { stage, outcomes, scheduleTypes: lupon ? luponScheduleTypes(data) : [] } });
  }
  res.json(data);
});

router.patch("/:id/jurisdiction", requireAuth, requireRole("punong", "secretary"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { result, reason } = req.body;

  const updatesByResult = {
    "Potentially covered": { type: "Lupon", workflow_stage: "Summons issued" },
    "Potentially not covered": { type: "Non-Lupon", workflow_stage: null },
    "Requires further verification": {},
  };
  const updates = Object.hasOwn(updatesByResult, result) ? updatesByResult[result] : null;

  if (!updates) return res.status(400).json({ error: "Invalid jurisdiction result" });

  const { data: existing, error: lookupError } = await supabase.from("complaints")
    .select("type, status, workflow_stage").eq("id", req.params.id).single();
  if (lookupError || !existing) return res.status(404).json({ error: "Case not found" });
  if (existing.type === "Lupon" && (existing.status === "Closed" || existing.workflow_stage !== "Jurisdiction review")) {
    return res.status(409).json({ error: "Jurisdiction review is available only at the jurisdiction stage." });
  }
  let update = supabase
    .from("complaints")
    .update(updates)
    .eq("id", req.params.id);
  if (existing.type === "Lupon") update = update.eq("workflow_stage", "Jurisdiction review").neq("status", "Closed");
  const { data, error } = await update.select().single();

  if (error) return res.status(500).json({ error: error.message });

  await supabase.from("case_status_logs").insert({
    complaint_id: req.params.id,
    outcome: result,
    notes: reason,
    authorized_by: req.user.id,
  });

  res.json(data);

  logAudit({ actorId: req.user.id, action: "Reviewed jurisdiction", module: "Jurisdiction", complaintId: req.params.id });
});

router.patch("/:id/workflow", requireAuth, requireRole("punong", "secretary", "lupon"), async (req, res) => {
  const supabase = getSupabaseClient();
  const { outcome, notes, expectedStage } = req.body ?? {};

  const { data: existing, error: fetchError } = await supabase
    .from("complaints")
    .select("workflow_stage, type, status")
    .eq("id", req.params.id)
    .single();

  if (fetchError || !existing) return res.status(404).json({ error: "Case not found" });

  const workflow = workflowModuleFor(existing.type);
  const classified = ["Lupon", "Non-Lupon"].includes(existing.type);
  const currentStage = existing.type === "Non-Lupon" ? nonLuponWorkflow.resolveStage(existing) : existing.workflow_stage || workflow.STAGES[0];
  if (classified && existing.status === "Closed") return res.status(409).json({ error: "This case is closed." });

  if (!workflow.canActOnStage(currentStage, req.user.role)) {
    return res.status(403).json({ error: `${req.user.role} cannot act on stage "${currentStage}"` });
  }

  if (!workflow.getAllowedOutcomes(currentStage).includes(outcome)) {
    return res.status(400).json({ error: `"${outcome}" is not a valid outcome for "${currentStage}"` });
  }

  const nextStage = workflow.getNextStage(currentStage, outcome);
  if (classified) {
    if (expectedStage !== undefined && expectedStage !== currentStage) {
      return res.status(409).json({ error: "The case stage changed. Reload the case before recording a transition." });
    }
    if (notes != null && (typeof notes !== "string" || notes.length > 4000)) {
      return res.status(400).json({ error: "Use at most 4,000 characters for transition notes." });
    }
  }
  if (existing.type === "Lupon") {
    try {
      const issue = await luponTransitionIssue(supabase, req.params.id, currentStage, outcome);
      if (issue) return res.status(409).json({ error: issue });
    } catch {
      return res.status(500).json({ error: "Could not verify workflow prerequisites." });
    }
  }
  const activeStatus = existing.type === "Non-Lupon" ? "Active" : "Under Mediation";

  let newStatus = activeStatus;
  if (nextStage === "Closed") {
    newStatus = "Closed";
  } else if (nextStage === "Settlement monitoring" || outcome === "Settlement reached") {
    newStatus = "Settlement monitoring";
  } else if (nextStage === "Proper disposition") {
    newStatus = "Proper disposition";
  }

  let update = supabase
    .from("complaints")
    .update({
      workflow_stage: nextStage,
      status: newStatus,
    })
    .eq("id", req.params.id);
  if (classified) {
    update = existing.workflow_stage ? update.eq("workflow_stage", existing.workflow_stage) : update.is("workflow_stage", null);
    update = update.neq("status", "Closed");
  }
  const { data, error } = classified ? await update.select().maybeSingle() : await update.select().single();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(409).json({ error: "The case stage changed. Reload the case before recording a transition." });

  const { error: historyError } = await supabase.from("case_status_logs").insert({
    complaint_id: req.params.id,
    previous_stage: currentStage,
    outcome,
    next_stage: nextStage,
    authorized_by: req.user.id,
    notes,
  });

  if (historyError) console.error("Workflow history insert failed:", historyError.code);
  res.json(historyError && classified ? { ...data, historyRecorded: false } : data);

  const message = `Case ${data.reference_number || req.params.id} moved to "${nextStage}" (${outcome}).`;
  notify({ recipientId: data.complainant_id, complaintId: data.id, message });
  notify({ recipientId: data.respondent_id, complaintId: data.id, message });
  logAudit({
    actorId: req.user.id,
    action: "Recorded workflow transition",
    module: "Workflow",
    complaintId: data.id,
  });
});

export default router;
