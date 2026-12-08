const pangkatHearingTypes = ["Pangkat conciliation", "Pangkat Hearing"];

export function punongFacilitators(caseType, hearingType, profiles = []) {
  return profiles.filter((person) =>
    (hearingType !== "Punong Barangay mediation" || person.role === "punong")
    && (caseType !== "Lupon" || !pangkatHearingTypes.includes(hearingType) || person.onPanel));
}
