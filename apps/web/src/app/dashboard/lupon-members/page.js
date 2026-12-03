import { withDashboardAccess } from "@/lib/dashboardAccess";
import LuponMembersPage from "./LuponMembersPage";

export default withDashboardAccess("/dashboard/lupon-members", LuponMembersPage);
