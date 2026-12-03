import { withDashboardAccess } from "@/lib/dashboardAccess";
import MyCasesPage from "./MyCasesPage";

export default withDashboardAccess("/dashboard/my-cases", MyCasesPage);
