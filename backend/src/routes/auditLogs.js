import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";

const router = Router();

const fields = "id, actor_id, action, module, complaint_id, created_at, actor:profiles(full_name), complaint:complaints(reference_number)";
const batchSize = 250;
const safeActivity = (action) => /^Sent test SMS to\b/i.test(action) ? "Sent test SMS" : action;

router.get("/admin", requireAuth, requireRole("admin"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const offset = Number(req.query.offset ?? 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - batchSize) {
    return res.status(400).json({ error: "Invalid audit log offset." });
  }

  const { data, error } = await getSupabaseClient()
    .from("audit_logs")
    .select(fields)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(offset, offset + batchSize - 1);

  if (error) {
    console.error("Admin audit log query failed", { code: error.code });
    return res.status(500).json({ error: "Could not load audit logs." });
  }
  const entries = data.map(({ id, created_at, actor, action, module, complaint }) => ({
    id,
    created_at,
    actorName: actor?.full_name ?? null,
    activity: safeActivity(action),
    module,
    caseReference: complaint?.reference_number ?? null,
  }));
  return res.json({ entries, nextOffset: data.length === batchSize ? offset + batchSize : null });
});

router.get("/", requireAuth, requireRole("admin", "punong", "secretary", "lupon"), async (req, res) => {
  const supabase = getSupabaseClient();
  let query = supabase.from("audit_logs").select(fields);

  if (req.query.complaintId) {
    query = query.eq("complaint_id", req.query.complaintId);
  }

  const { data, error } = await query.order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map((entry) => ({ ...entry, action: safeActivity(entry.action) })));
});

export default router;
