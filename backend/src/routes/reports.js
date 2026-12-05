import { Router } from "express";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";
import { ELIGIBLE_OFFICIAL_ROLES } from "../lib/luponMembership.js";

const router = Router();
const pageSize = 500;
const monthKey = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Manila", year: "numeric", month: "2-digit",
});

function manilaDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const calendarDay = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(calendarDay.getTime()) || calendarDay.toISOString().slice(0, 10) !== value) return null;
  return new Date(`${value}T00:00:00+08:00`);
}

async function readAll(query) {
  const rows = [];
  query = query.order("id", { ascending: true });
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) return { error };
    rows.push(...data);
    if (data.length < pageSize) return { data: rows };
  }
}

function increment(counts, key) {
  counts[key] = (counts[key] || 0) + 1;
}

function adminAssignments(formations) {
  const officials = new Map();
  for (const formation of formations) {
    for (const person of [formation.chairperson, formation.secretary, formation.member]) {
      if (!person?.id || !person.full_name || !ELIGIBLE_OFFICIAL_ROLES.includes(person.role)) continue;
      if (!officials.has(person.id)) officials.set(person.id, { name: person.full_name, cases: new Set() });
      officials.get(person.id).cases.add(formation.complaint_id);
    }
  }
  const names = new Map();
  const counts = Object.create(null);
  for (const { name, cases } of officials.values()) {
    let number = names.get(name) || 1;
    let label = name;
    while (Object.hasOwn(counts, label)) label = `${name} (${++number})`;
    names.set(name, number);
    counts[label] = cases.size;
  }
  return counts;
}

router.get(
  "/summary",
  requireAuth,
  requireRole("admin", "punong", "secretary", "lupon"),
  async (req, res) => {
    const supabase = getSupabaseClient();
    const includeProponents = req.user.role !== "admin";
    const { dateFrom, dateTo, filedBy, type, status, search } = req.query;
    if ([dateFrom, dateTo, filedBy, type, status, search].some((value) => value !== undefined && typeof value !== "string")) {
      return res.status(400).json({ error: "Invalid report filters." });
    }

    const summaryFields = "id, status, type, category:complaint_categories(name), priority:priority_levels(name)";
    let query = supabase.from("complaints").select(includeProponents
      ? `${summaryFields}, complainant:profiles!complainant_id(full_name)`
      : `${summaryFields}, filed_at`);
    if (includeProponents) {
      if (dateFrom) query = query.gte("filed_at", dateFrom);
      if (dateTo) query = query.lte("filed_at", dateTo);
    } else {
      const start = dateFrom ? manilaDate(dateFrom) : null;
      const end = dateTo ? manilaDate(dateTo) : null;
      if ((dateFrom && !start) || (dateTo && !end) || (start && end && start > end)) {
        return res.status(400).json({ error: "Enter a valid filing date range." });
      }
      if (start) query = query.gte("filed_at", start.toISOString());
      if (end) query = query.lt("filed_at", new Date(end.getTime() + 86400000).toISOString());
    }
    if (filedBy) query = query.eq("created_by", filedBy);
    if (type && type !== "All") query = query.eq("type", type);
    if (status && status !== "All") query = query.eq("status", status);
    if (search) {
      if (includeProponents) {
        query = query.or(`title.ilike.%${search}%,reference_number.ilike.%${search}%`);
      } else {
        query = query.ilike("reference_number", `%${search}%`);
      }
    }

    const { data, error } = includeProponents ? await query : await readAll(query);
    if (error) return res.status(500).json({ error: "Could not load the case report." });

    const byStatus = Object.create(null);
    const byType = Object.create(null);
    const byCategory = Object.create(null);
    const byPriority = Object.create(null);
    const byProponent = Object.create(null);
    const byMonth = Object.create(null);
    let closed = 0;

    for (const row of data) {
      increment(byStatus, row.status);
      increment(byType, row.type);
      const categoryName = row.category?.name || "Uncategorized";
      const priorityName = row.priority?.name || "Unset";
      increment(byCategory, categoryName);
      increment(byPriority, priorityName);
      if (includeProponents) {
        const proponentName = row.complainant?.full_name || "Unknown";
        increment(byProponent, proponentName);
      } else if (row.filed_at) {
        increment(byMonth, monthKey.format(new Date(row.filed_at)));
      }
      if (row.status === "Closed") closed += 1;
    }

    let byLupon = Object.create(null);
    const complaintIds = data.filter((row) => includeProponents || row.type === "Lupon").map((row) => row.id);
    if (!includeProponents) {
      const formations = [];
      for (let offset = 0; offset < complaintIds.length; offset += 100) {
        const result = await readAll(supabase
          .from("pangkat_formations")
          .select("complaint_id, chairperson:profiles!chairperson_id(id,full_name,role), secretary:profiles!secretary_id(id,full_name,role), member:profiles!member_id(id,full_name,role)")
          .in("complaint_id", complaintIds.slice(offset, offset + 100)));
        if (result.error) return res.status(500).json({ error: "Could not load Pangkat assignments." });
        formations.push(...result.data);
      }
      byLupon = adminAssignments(formations);
    }
    if (includeProponents && complaintIds.length > 0) {
      const { data: formations, error: pangkatError } = await supabase
        .from("pangkat_formations")
        .select(
          "complaint_id, chairperson:profiles!chairperson_id(full_name), secretary:profiles!secretary_id(full_name), member:profiles!member_id(full_name)"
        )
        .in("complaint_id", complaintIds);

      if (pangkatError) return res.status(500).json({ error: pangkatError.message });

      for (const formation of formations) {
        for (const person of [formation.chairperson, formation.secretary, formation.member]) {
          const name = person?.full_name;
          if (!name) continue;
          increment(byLupon, name);
        }
      }
    }

    res.json({
      total: data.length,
      active: data.length - closed,
      closed,
      byStatus,
      byType,
      byCategory,
      byPriority,
      ...(includeProponents ? { byProponent } : {}),
      ...(!includeProponents ? { byMonth: Object.fromEntries(Object.entries(byMonth).sort(([a], [b]) => a.localeCompare(b))) } : {}),
      byLupon,
    });
  }
);

export default router;
