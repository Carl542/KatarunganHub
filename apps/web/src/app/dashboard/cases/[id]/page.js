import { withDashboardAccess } from "@/lib/dashboardAccess";
import CaseDetailsPage from "./CaseDetailsPage";

export default withDashboardAccess("/dashboard/cases/[id]", CaseDetailsPage);
