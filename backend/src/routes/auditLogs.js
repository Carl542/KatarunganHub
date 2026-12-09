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

const secretaryActions = new Map([
  ["Cases", new Set(["Registered case"])],
  ["Scheduling", new Set(["Added schedule"])],
  ["Jurisdiction", new Set(["Reviewed jurisdiction"])],
  ["Workflow", new Set(["Recorded workflow transition"])],
  ["Pangkat", new Set(["Recorded Pangkat formation"])],
  ["Attendance", new Set(["Recorded attendance", "Recorded attendance with session snapshot"])],
  ["Documents", new Set(["Created document", "Approved document"])],
]);

const punongActions = new Map([
  ...secretaryActions,
  ["Lupon Profiles", new Set(["Added Lupon profile", "Updated Lupon profile", "Removed Lupon profile"])],
  ["User Accounts", new Set([
    "Updated own contact number", "Reset user password", "Updated user account",
    ...["admin", "punong", "secretary", "lupon", "complainant", "respondent"].map((role) => `Registered new ${role} account`),
  ])],
  ["Settings", new Set(["Updated settings", "Submitted test SMS", "Sent test SMS"])],
]);
const punongPageSize = 10;

function punongDisplay(row) {
  const actions = punongActions.get(row.module);
  const action = typeof row.action === "string" ? safeActivity(row.action) : "";
  return {
    module: actions ? row.module : "Other",
    activity: actions?.has(action) ? action : "Activity details unavailable",
  };
}

const pageSize = 25;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function manilaMidnight(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const midnight = Date.parse(value + "T00:00:00Z");
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== value) return NaN;
  return midnight - 8 * 60 * 60 * 1000;
}

async function secretaryAudit(req, res, legacy = false) {
  res.set("Cache-Control", "no-store");
  const { search = "", module = "", actor = "", from = "", to = "", page = "1", complaintId = "" } = req.query;
  if ([search, module, actor, from, to, page, complaintId].some((value) => typeof value !== "string")) {
    return res.status(400).json({ error: "Invalid audit log filters." });
  }
  const pageNumber = Number(page);
  const start = from ? manilaMidnight(from) : -Infinity;
  const lastDay = to ? manilaMidnight(to) : Infinity;
  if (search.length > 160 || (module && !secretaryActions.has(module)) ||
      (actor && !uuid.test(actor)) || (complaintId && !uuid.test(complaintId)) ||
      Number.isNaN(start) || Number.isNaN(lastDay) || start > lastDay ||
      !/^\d+$/.test(page) || !Number.isSafeInteger(pageNumber * pageSize) || pageNumber < 1) {
    return res.status(400).json({ error: "Invalid audit log filters." });
  }

  const keyword = search.trim().toLowerCase();
  const scopedFields = fields.replace("complaints(", "complaints!inner(");
  const entries = [];
  const actors = new Map();
  const modules = new Set();
  let total = 0;
  const firstRecord = (pageNumber - 1) * pageSize;

  // Search includes joined actor names and case references. Count only authorized matches.
  for (let offset = 0; ; offset += batchSize) {
    let query = getSupabaseClient().from("audit_logs")
      .select(scopedFields)
      .in("module", [...secretaryActions.keys()]);
    if (complaintId) query = query.eq("complaint_id", complaintId);
    const { data, error } = await query
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + batchSize - 1);

    if (error) {
      console.error("Secretary audit log query failed", { code: error.code });
      return res.status(500).json({ error: "Could not load audit logs." });
    }

    for (const row of data) {
      if (!row.complaint_id || !row.complaint || !secretaryActions.get(row.module)?.has(row.action)) continue;
      const actorName = row.actor?.full_name ?? null;
      const caseReference = row.complaint.reference_number ?? null;
      if (legacy) {
        const { id, actor_id, action, module, complaint_id, created_at } = row;
        entries.push({ id, actor_id, action, module, complaint_id, created_at,
          actor: actorName ? { full_name: actorName } : null,
          complaint: { reference_number: caseReference } });
        if (entries.length === 1000) return res.json(entries);
        continue;
      }

      if (row.actor_id && !actors.has(row.actor_id)) actors.set(row.actor_id, actorName ?? "Unrecorded actor");
      modules.add(row.module);
      const timestamp = Date.parse(row.created_at);
      if ((module && row.module !== module) || (actor && row.actor_id !== actor) ||
          timestamp < start || timestamp >= lastDay + 86_400_000 ||
          (keyword && ![actorName, row.action, row.module, caseReference].some((value) =>
            value?.toLowerCase().includes(keyword)))) continue;

      if (total >= firstRecord && entries.length < pageSize) {
        entries.push({ id: row.id, timestamp: row.created_at, actorName, action: row.action,
          module: row.module, caseId: row.complaint_id, caseReference });
      }
      total += 1;
    }
    if (data.length < batchSize) break;
  }

  if (legacy) return res.json(entries);
  return res.json({ entries, total, pageSize, modules: [...modules].sort(),
    actors: [...actors].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)) });
}

router.get("/punong", requireAuth, requireRole("punong"), async (req, res) => {
  res.set("Cache-Control", "no-store");
  const { search = "", module = "", from = "", to = "", page = "1" } = req.query;
  if ([search, module, from, to, page].some((value) => typeof value !== "string")) {
    return res.status(400).json({ error: "Invalid audit log filters." });
  }

  const start = from ? manilaMidnight(from) : -Infinity;
  const end = to ? manilaMidnight(to) : Infinity;
  const pageNumber = Number(page);
  if (search.length > 160 || (module && module !== "Other" && !punongActions.has(module)) ||
      Number.isNaN(start) || Number.isNaN(end) || start > end ||
      !/^\d+$/.test(page) || pageNumber < 1 || !Number.isSafeInteger(pageNumber * punongPageSize)) {
    return res.status(400).json({ error: "Invalid audit log filters." });
  }

  const keyword = search.trim().toLowerCase();
  const entries = [];
  const modules = new Set();
  const first = (pageNumber - 1) * punongPageSize;
  let total = 0;

  for (let offset = 0; ; offset += batchSize) {
    const { data, error } = await getSupabaseClient().from("audit_logs").select(fields)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(offset, offset + batchSize - 1);
    if (error) {
      console.error("Punong audit log query failed", { code: error.code });
      return res.status(500).json({ error: "Could not load audit logs." });
    }

    for (const row of data) {
      const display = punongDisplay(row);
      const actorName = row.actor?.full_name ?? null;
      const caseReference = row.complaint?.reference_number ?? null;
      const timestamp = Date.parse(row.created_at);
      modules.add(display.module);
      if ((module && display.module !== module) ||
          (from && !(timestamp >= start)) || (to && !(timestamp < end + 86_400_000)) ||
          (keyword && ![actorName, display.activity, display.module, caseReference].some((value) =>
            value?.toLowerCase().includes(keyword)))) continue;
      if (total >= first && entries.length < punongPageSize) {
        entries.push({ id: row.id, timestamp: row.created_at, actorName, ...display,
          caseId: caseReference ? row.complaint_id : null, caseReference });
      }
      total += 1;
    }
    if (data.length < batchSize) break;
  }

  return res.json({ entries, total, pageSize: punongPageSize, modules: [...modules].sort() });
});

router.get("/secretary", requireAuth, requireRole("secretary"), (req, res) => secretaryAudit(req, res));


router.get("/", requireAuth, requireRole("admin", "punong", "secretary"), async (req, res) => {
  if (req.user.role === "secretary") return secretaryAudit(req, res, true);
  const supabase = getSupabaseClient();
  let query = supabase.from("audit_logs").select(fields);

  if (req.query.complaintId) {
    query = query.eq("complaint_id", req.query.complaintId);
  }

  const { data, error } = await query.order("created_at", { ascending: false });
  if (req.user.role === "punong") {
    res.set("Cache-Control", "no-store");
    if (error) return res.status(500).json({ error: "Could not load audit logs." });
    // Existing case-level callers rely on the legacy response shape.
    return res.json(data.map((row) => {
      const { activity, module } = punongDisplay(row);
      const { id, actor_id, complaint_id, created_at, actor, complaint } = row;
      return { id, actor_id, complaint_id, created_at, action: activity, module,
        actor: actor ? { full_name: actor.full_name } : null,
        complaint: complaint ? { reference_number: complaint.reference_number } : null };
    }));
  }
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map((entry) => ({ ...entry, action: safeActivity(entry.action) })));
});

export default router;
