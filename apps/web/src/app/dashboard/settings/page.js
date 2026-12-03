import { withDashboardAccess } from "@/lib/dashboardAccess";
import SettingsPage from "./SettingsPage";

export default withDashboardAccess("/dashboard/settings", SettingsPage);
