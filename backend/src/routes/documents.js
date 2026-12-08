import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { requireCaseAccess, requirePangkatOfficer } from "../middleware/caseAccess.js";
import { safeFilename, validateCaseUpload } from "../middleware/caseUpload.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { VALID_DOCUMENT_TYPES } from "../lib/documentTypes.js";
import { logAudit } from "../lib/auditLog.js";

const router = Router({ mergeParams: true });
const STAFF_ROLES = ["punong", "secretary", "lupon"];
const BUCKET = "case-documents";

router.post("/", requireAuth, requireRole(...STAFF_ROLES), requireCaseAccess, requirePangkatOfficer("secretary"), validateCaseUpload, async (req, res) => {
  const { type } = req.body ?? {};

  if (!VALID_DOCUMENT_TYPES.includes(type)) {
    return res.status(400).json({ error: `"${type}" is not a recognized document type` });
  }

  const supabase = getSupabaseClient();
  let storagePath = null;
  let originalFilename = null;

  if (req.caseUpload) {
    const { buffer, contentType, storageFilename } = req.caseUpload;
    storagePath = `${req.complaint.id}/${storageFilename}`;
    originalFilename = req.caseUpload.originalFilename;
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, buffer, { contentType });
    if (uploadError) return res.status(500).json({ error: uploadError.message });
  }

  const { data, error } = await supabase
    .from("documents")
    .insert({
      complaint_id: req.params.complaintId,
      type,
      status: "Draft",
      version: "v1.0",
      prepared_by: req.user.id,
      storage_path: storagePath,
      original_filename: originalFilename,
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);

  logAudit({ actorId: req.user.id, action: "Created document", module: "Documents", complaintId: req.params.complaintId });
});

router.get("/", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select("*")
    .eq("complaint_id", req.params.complaintId)
    .order("created_at", { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.get("/:docId/download", requireAuth, requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data: doc, error } = await supabase
    .from("documents")
    .select("storage_path, original_filename, complaint_id")
    .eq("id", req.params.docId)
    .single();

  if (error || !doc || doc.complaint_id !== req.params.complaintId || !doc.storage_path) {
    return res.status(404).json({ error: "File not found" });
  }

  const { data: file, error: downloadError } = await supabase.storage.from(BUCKET).download(doc.storage_path);
  if (downloadError) return res.status(500).json({ error: downloadError.message });

  const buffer = Buffer.from(await file.arrayBuffer());
  res.setHeader("Content-Disposition", `attachment; filename="${safeFilename(doc.original_filename, "document")}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.send(buffer);
});

router.patch("/:docId", requireAuth, requireRole("punong"), requireCaseAccess, async (req, res) => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .update({ status: "Approved", approved_by: req.user.id })
    .eq("id", req.params.docId)
    .eq("complaint_id", req.params.complaintId)
    .eq("status", "Draft")
    .in("type", VALID_DOCUMENT_TYPES)
    .select()
    .maybeSingle();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(409).json({ error: "Only a supported draft belonging to this case can be approved." });
  res.json(data);

  logAudit({ actorId: req.user.id, action: "Approved document", module: "Documents", complaintId: req.params.complaintId });
});

export default router;
