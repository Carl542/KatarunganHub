import { getSupabaseClient } from "./supabaseClient.js";

export async function logAudit({ actorId, action, module, complaintId }) {
  const supabase = getSupabaseClient();
  try {
    const { error } = await supabase.from("audit_logs").insert({
      actor_id: actorId,
      action,
      module,
      complaint_id: complaintId,
    });
    if (error) console.error("logAudit() insert failed:", error.code);
    return !error;
  } catch (err) {
    console.error("logAudit() failed:", err.message);
    return false;
  }
}
