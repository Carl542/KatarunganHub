import { withDashboardAccess } from "@/lib/dashboardAccess";
import CasePrintPage from "./CasePrintPage";

export default withDashboardAccess("/dashboard/cases/[id]/print", CasePrintPage);
