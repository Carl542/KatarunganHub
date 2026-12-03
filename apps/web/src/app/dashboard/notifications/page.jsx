import { withDashboardAccess } from "@/lib/dashboardAccess";
import NotificationsPage from "./NotificationsPage";

export default withDashboardAccess("/dashboard/notifications", NotificationsPage);
