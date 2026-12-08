import { latestFormation } from "../lib/luponCaseRules.js";

export function pangkatPosition(formation, userId) {
  if (formation?.chairperson_id === userId) return "chairperson";
  if (formation?.secretary_id === userId) return "secretary";
  if (formation?.member_id === userId) return "member";
  return null;
}

export async function luponCaseAccess(supabase, userId, caseId) {
  const [formation, assignment] = await Promise.all([
    latestFormation(supabase, caseId),
    supabase.from("case_assignments").select("complaint_id")
      .eq("assignee_id", userId).eq("complaint_id", caseId).limit(1).maybeSingle(),
  ]);
  if (assignment.error) throw assignment.error;
  const position = pangkatPosition(formation, userId);
  return { assigned: Boolean(position || assignment.data), position, formation };
}

export async function luponCaseIds(supabase, userId) {
  const ids = new Set();
  const candidates = new Set();
  for (let start = 0; ; start += 250) {
    const [direct, panel] = await Promise.all([
      supabase.from("case_assignments").select("complaint_id").eq("assignee_id", userId)
        .order("id").range(start, start + 249),
      supabase.from("pangkat_formations").select("complaint_id")
        .or(`chairperson_id.eq.${userId},secretary_id.eq.${userId},member_id.eq.${userId}`)
        .order("id").range(start, start + 249),
    ]);
    if (direct.error || panel.error) throw direct.error || panel.error;
    for (const row of direct.data) if (row.complaint_id) ids.add(row.complaint_id);
    for (const row of panel.data) if (row.complaint_id) candidates.add(row.complaint_id);
    if (direct.data.length < 250 && panel.data.length < 250) break;
  }

  // A historical panel entry does not grant access after a replacement.
  for (let start = 0, pending = [...candidates].filter((id) => !ids.has(id)); start < pending.length; start += 100) {
    const chunk = pending.slice(start, start + 100);
    for (let offset = 0, seen = new Set(); ; offset += 250) {
      const { data, error } = await supabase.from("pangkat_formations")
        .select("complaint_id,chairperson_id,secretary_id,member_id").in("complaint_id", chunk)
        .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + 249);
      if (error) throw error;
      for (const row of data) {
        if (seen.has(row.complaint_id)) continue;
        seen.add(row.complaint_id);
        if (pangkatPosition(row, userId)) ids.add(row.complaint_id);
      }
      if (data.length < 250 || seen.size === chunk.length) break;
    }
  }
  return [...ids];
}
