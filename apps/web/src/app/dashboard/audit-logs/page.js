import { withDashboardAccess } from "@/lib/dashboardAccess";
import AuditLogsPage from "./AuditLogsPage";

export default withDashboardAccess("/dashboard/audit-logs", AuditLogsPage);
