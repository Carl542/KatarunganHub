import { withDashboardAccess } from "@/lib/dashboardAccess";
import ReportsPage from "./ReportsPage";

export default withDashboardAccess("/dashboard/reports", ReportsPage);
