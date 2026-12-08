import { membershipStatus } from "./luponMembership.js";

export const UUID = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
export const ATTENDANCE_VALUES = ["Present", "Absent", "Excused"];
const pangkatHearingTypes = ["Pangkat conciliation", "Pangkat Hearing"];
export const PANGKAT_SCHEDULING_STAGES = ["Pangkat formation", "Pangkat conciliation"];
const yearFormat = new Intl.DateTimeFormat("en", { timeZone: "Asia/Manila", year: "numeric" });
export const manilaDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", dateStyle: "short" });
const scheduleTypes = {
  "Summons issued": ["Summons", "Punong Barangay mediation"],
  "Punong Barangay mediation": ["Punong Barangay mediation", "Follow-up conference"],
  "Pangkat formation": pangkatHearingTypes,
  "Pangkat conciliation": [...pangkatHearingTypes, "Follow-up conference"],
  "Settlement monitoring": ["Follow-up conference"],
};

export function luponScheduleTypes(record) {
  return record.status !== "Closed" && Object.hasOwn(scheduleTypes, record.workflow_stage)
    ? scheduleTypes[record.workflow_stage] : [];
}

export function punongScheduleTypes(record, hasPangkat = true) {
  if (record.status === "Closed" || record.workflow_stage === "Closed") return [];
  return record.type === "Lupon" ? luponScheduleTypes(record).filter((type) => hasPangkat || !isPangkatHearing(type))
    : ["Summons", "Punong Barangay mediation", "Pangkat conciliation", "Follow-up conference"];
}

export function isPangkatHearing(type) {
  return pangkatHearingTypes.includes(type);
}

export function validCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export async function activeLuponMembers(supabase, year = Number(yearFormat.format(new Date())), memberIds = null) {
  let lookup = supabase.from("lupon_profiles")
    .select("profile_id,term,profile:profiles!lupon_profiles_profile_id_fkey(full_name,role,status)");
  if (memberIds) lookup = lookup.in("profile_id", memberIds);
  const { data, error } = await lookup;
  if (error) throw error;
  return data.filter((row) => row.profile_id && membershipStatus(row, year) === "Active");
}

export async function latestFormation(supabase, id) {
  const { data, error } = await supabase.from("pangkat_formations")
    .select("chairperson_id, secretary_id, member_id")
    .eq("complaint_id", id).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data;
}

export async function luponTransitionIssue(supabase, id, stage, outcome) {
  if (outcome === "Pangkat formed") {
    return await latestFormation(supabase, id) ? null : "Record the Pangkat formation first.";
  }
  if (stage === "Summons issued" && outcome === "Proceed to mediation") {
    const { data, error } = await supabase.from("mediation_schedules").select("id")
      .eq("complaint_id", id).eq("type", "Punong Barangay mediation").in("status", ["Scheduled", "Completed"]).limit(1);
    if (error) throw error;
    return data.length ? null : "Record the mediation schedule before proceeding.";
  }
  const nonappearance = ["Complainant failed to appear", "Respondent failed to appear"].includes(outcome);
  const proceedings = ["Settlement reached", "No settlement", "Conciliation failed", "Voluntary arbitration"].includes(outcome);
  if (!nonappearance && !proceedings) return null;
  const types = stage === "Pangkat conciliation" ? pangkatHearingTypes : ["Punong Barangay mediation"];
  const { data, error } = await supabase.from("attendance_records")
    .select("schedule_id,created_at,complainant_attendance,respondent_attendance,schedule:mediation_schedules!inner(complaint_id,type,status,scheduled_at)")
    .eq("complaint_id", id).eq("schedule.complaint_id", id)
    .in("schedule.type", types).in("schedule.status", ["Scheduled", "Completed"]);
  if (error) throw error;
  const eligible = data.filter((row) => {
    const meeting = Date.parse(row.schedule?.scheduled_at);
    const recorded = Date.parse(row.created_at);
    return row.schedule_id && Number.isFinite(meeting) && Number.isFinite(recorded) && recorded >= meeting && meeting <= Date.now();
  });
  const bySchedule = new Map();
  for (const row of eligible) {
    if (!bySchedule.has(row.schedule_id)) bySchedule.set(row.schedule_id, []);
    bySchedule.get(row.schedule_id).push(row);
  }
  const valid = [...bySchedule.values()].some((entries) => entries.every((row) => {
    if (nonappearance) {
      const key = outcome.startsWith("Complainant") ? "complainant_attendance" : "respondent_attendance";
      return row[key] === "Absent";
    }
    return row.complainant_attendance === "Present" && row.respondent_attendance === "Present";
  }));
  return valid ? null : "Record attendance for an applicable hearing before recording this outcome.";
}
