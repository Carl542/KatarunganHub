import { luponCaseAccess } from "./luponAccess.js";
import { getSupabaseClient } from "../lib/supabaseClient.js";

const STAFF_ROLES = ["punong", "secretary", "lupon"];

// Ensures the authenticated user is either staff or a party (complainant/
// respondent) on the case identified by req.params.complaintId. Attaches the
// fetched complaint as req.complaint so callers don't have to re-fetch it.
export async function requireCaseAccess(req, res, next) {
  if (req.user.role === "admin") return res.status(403).json({ error: "Forbidden" });

  const supabase = getSupabaseClient();
  const { data: complaint, error } = await supabase
    .from("complaints")
    .select("*")
    .eq("id", req.params.complaintId)
    .single();

  if (error || !complaint) return res.status(404).json({ error: "Case not found" });

  if (req.user.role === "lupon") {
    try {
      const access = await luponCaseAccess(supabase, req.user.id, complaint.id);
      if (!access.assigned) return res.status(403).json({ error: "This case is not assigned to you." });
      req.pangkatPosition = access.position;
    } catch {
      return res.status(500).json({ error: "Could not verify case assignment." });
    }
  }

  const isParty = complaint.complainant_id === req.user.id || complaint.respondent_id === req.user.id;
  const isStaff = STAFF_ROLES.includes(req.user.role);
  if (!isStaff && !isParty) return res.status(403).json({ error: "Forbidden" });

  req.complaint = complaint;
  next();
}

export function requirePangkatOfficer(position, stages = ["Pangkat conciliation"]) {
  return (req, res, next) => {
    if (req.user.role === "lupon" && (req.pangkatPosition !== position
      || req.complaint.type !== "Lupon" || req.complaint.status === "Closed"
      || !stages.includes(req.complaint.workflow_stage))) {
      return res.status(403).json({ error: "This action requires the designated Pangkat officer at the applicable workflow stage." });
    }
    next();
  };
}
