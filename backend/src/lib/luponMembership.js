export const ELIGIBLE_OFFICIAL_ROLES = ["punong", "secretary", "lupon"];
export const LUPON_POSITION = "Lupon Member";

const TERM = /^([1-9]\d{3})\s*[-–—]\s*([1-9]\d{3})$/;
const FIELDS = {
  term: ["term", "Term", 20],
  contact: ["contact", "Contact", 40],
  availability: ["availability", "Availability", 160],
  skill: ["skill", "Specialization", 160],
  conflictNotes: ["conflict_notes", "Conflict notes", 1000],
};

export function membershipStatus({ profile, term }, year) {
  if (!profile) return "Unlinked";
  if (profile.status !== "Active") return profile.status === "Inactive" ? "Inactive" : "Account status unavailable";
  if (!ELIGIBLE_OFFICIAL_ROLES.includes(profile.role)) return "Ineligible";
  if (!term?.trim()) return "Active";
  const range = term.trim().match(TERM);
  if (!range || Number(range[1]) > Number(range[2])) return "Term unverified";
  if (year < Number(range[1])) return "Term upcoming";
  if (year > Number(range[2])) return "Term ended";
  return "Active";
}

export function readMembershipFields(body) {
  const fields = {};
  for (const [key, [column, label, limit]] of Object.entries(FIELDS)) {
    if (body[key] === undefined) continue;
    const raw = body[key];
    if (raw !== null && typeof raw !== "string") return { error: `${label} must be text.` };
    const value = raw?.trim() || "";
    const controls = key === "conflictNotes" ? /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/ : /[\x00-\x1f\x7f]/;
    if (value.length > limit || controls.test(value)) {
      return { error: `${label} must be plain text and at most ${limit} characters.` };
    }
    if (key === "term" && value) {
      const range = value.match(TERM);
      if (!range || Number(range[1]) > Number(range[2])) {
        return { error: "Term must be a chronological year range such as 2025-2027." };
      }
      fields[column] = `${range[1]}-${range[2]}`;
    } else if (key === "contact" && value) {
      if (!/^\+?[\d ().-]+$/.test(value) || !/^\d{7,15}$/.test(value.replace(/\D/g, ""))) {
        return { error: "Contact must be a telephone number with 7 to 15 digits." };
      }
      fields[column] = value;
    } else {
      fields[column] = value || null;
    }
  }
  return { fields };
}
