import { withDashboardAccess } from "@/lib/dashboardAccess";
import RegisterCasePage from "./RegisterCasePage";

export default withDashboardAccess("/dashboard/cases/register", RegisterCasePage);
