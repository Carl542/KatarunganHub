import { withDashboardAccess } from "@/lib/dashboardAccess";
import SchedulesPage from "./SchedulesPage";

export default withDashboardAccess("/dashboard/schedules", SchedulesPage);
