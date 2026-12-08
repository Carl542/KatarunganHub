import { requireDashboardAccess } from "@/lib/dashboardAccess";
import { CurrentProfileProvider } from "@/lib/useCurrentProfile";
import { ROLES } from "@/lib/roles";
import AdminOverview from "./AdminOverview";
import CaseOverview from "./CaseOverview";
import SecretaryOverview from "./SecretaryOverview";
import LuponOverview from "./LuponOverview";
import CitizenOverview from "./CitizenOverview";

const CASE_STAFF_ROLES = ["punong"];
const CITIZEN_ROLES = ["complainant", "respondent"];

function greeting(timeZone) {
  const now = new Date();
  const hour = timeZone ? Number(new Intl.DateTimeFormat("en", { timeZone, hour: "numeric", hourCycle: "h23" }).format(now)) : now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const profile = await requireDashboardAccess("/dashboard");
  const isCaseStaff = CASE_STAFF_ROLES.includes(profile.role);
  const isCitizen = CITIZEN_ROLES.includes(profile.role);

  if (profile.role === "lupon") {
    return <>
      <h1 className="mb-1 font-display text-2xl font-semibold sm:text-3xl">Lupon Member Dashboard</h1>
      <p className="mt-1 text-sm font-semibold">{greeting("Asia/Manila")}, {profile.full_name}!</p>
      <p className="mb-4 text-foreground-muted">Monitor your assigned cases and upcoming conciliation hearings.</p>
      <LuponOverview />
    </>;
  }

  if (profile.role === "secretary") {
    return (
      <>
        <h1 className="mb-1 font-display text-2xl font-semibold sm:text-3xl">Secretary Dashboard</h1>
        <p className="mb-4 max-w-prose text-foreground-muted">Register complaints, coordinate hearings, and track barangay case progress.</p>
        <SecretaryOverview />
      </>
    );
  }

  return (
    <>
      {!isCitizen && (
        <>
          <h1 className={`font-display font-semibold mb-1 ${profile.role === "admin" ? "text-2xl sm:text-3xl" : "text-2xl"}`}>
            {profile.role === "admin" ? "System Administration" : `${greeting()}, ${profile.full_name}!`}
          </h1>
          <p className={`text-foreground-muted ${profile.role === "admin" ? "mb-4 max-w-prose" : "mb-6"}`}>
            {profile.role === "admin"
              ? "Manage accounts, Lupon profiles, and review recent system activity."
              : isCaseStaff
              ? "Here's what's happening across Katarungang Pambarangay cases."
              : `You are signed in as ${ROLES[profile.role] || profile.role}.`}
          </p>
        </>
      )}

      {profile.role === "admin" && <AdminOverview />}
      {isCaseStaff && <CurrentProfileProvider profile={profile}><CaseOverview /></CurrentProfileProvider>}
      {isCitizen && <CurrentProfileProvider profile={profile}><CitizenOverview /></CurrentProfileProvider>}
    </>
  );
}
