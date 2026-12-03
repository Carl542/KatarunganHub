import { withDashboardAccess } from "@/lib/dashboardAccess";
import UsersPage from "./UsersPage";

export default withDashboardAccess("/dashboard/users", UsersPage);
