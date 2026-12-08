import { luponCaseIds } from "../middleware/luponAccess.js";
import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { processHearingReminders } from "../lib/hearingReminders.js";

const router = Router();
const STAFF_ROLES = ["punong", "secretary", "lupon"];
const calendarFields = "*, complaint:complaints(reference_number,title), facilitator:profiles!facilitator_id(full_name)";

router.get("/", requireAuth, requireRole(...STAFF_ROLES), async (req, res) => {
  const supabase = getSupabaseClient();
  if (req.user.role === "lupon") {
    try {
      const ids = await luponCaseIds(supabase, req.user.id);
      const rows = [];
      for (let i = 0; i < ids.length; i += 100) {
        for (let offset = 0; ; offset += 250) {
          const { data, error } = await supabase.from("mediation_schedules")
            .select(calendarFields)
            .in("complaint_id", ids.slice(i, i + 100)).order("scheduled_at").order("id").range(offset, offset + 249);
          if (error) throw error;
          rows.push(...data);
          if (data.length < 250) break;
        }
      }
      return res.json(rows.sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at)));
    } catch {
      return res.status(500).json({ error: "Could not load assigned hearings." });
    }
  }
  if (req.user.role === "punong") {
    res.set("Cache-Control", "no-store");
    const records = [];
    const batchSize = 500;
    for (let offset = 0; ; offset += batchSize) {
      const { data, error } = await supabase.from("mediation_schedules").select(calendarFields)
        .order("scheduled_at").order("id").range(offset, offset + batchSize - 1);
      if (error) return res.status(500).json({ error: "Could not load schedules." });
      records.push(...data);
      if (data.length < batchSize) return res.json(records);
    }
  }
  const { data, error } = await supabase
    .from("mediation_schedules")
    .select(
      "*, complaint:complaints(reference_number, title, complainant:profiles!complainant_id(full_name), respondent:profiles!respondent_id(full_name)), facilitator:profiles!facilitator_id(full_name)"
    )
    .order("scheduled_at", { ascending: true });

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

router.post("/send-reminders", requireAuth, requireRole("admin"), async (req, res) => {
  if (req.body?.confirmed !== true) return res.status(400).json({ error: "Confirm sending the hearing reminders." });
  try {
    const { processed, errors, unavailable } = await processHearingReminders();
    if (unavailable) return res.status(503).json({ error: "No SMS gateway configured." });
    return res.json({ processed, errors });
  } catch {
    return res.status(500).json({ error: "Could not process hearing reminders." });
  }
});

export default router;
