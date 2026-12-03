import { withDashboardAccess } from "@/lib/dashboardAccess";
import CasesPage from "./CasesPage";

export default withDashboardAccess("/dashboard/cases", CasesPage);
