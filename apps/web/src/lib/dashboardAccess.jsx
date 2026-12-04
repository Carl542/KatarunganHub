import { redirect } from "next/navigation";
import { CurrentProfileProvider } from "./useCurrentProfile";
import { getCurrentProfile } from "./auth";
import { canAccessDashboardRoute } from "./dashboardPermissions";

export async function requireDashboardAccess(route) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (profile.status !== "Active" || !canAccessDashboardRoute(profile.role, "/dashboard")) redirect("/access-denied");
  if (!canAccessDashboardRoute(profile.role, route)) redirect("/dashboard");
  return profile;
}

export function withDashboardAccess(route, Page) {
  return async function ProtectedPage(props) {
    const profile = await requireDashboardAccess(route);
    return (
      <CurrentProfileProvider profile={profile}>
        <Page {...props} />
      </CurrentProfileProvider>
    );
  };
}
