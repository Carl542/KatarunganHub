import { ROLES } from "./roles";

export const STAFF_ROLES = ["admin", "punong", "secretary", "lupon"];
const CASE_STAFF_ROLES = STAFF_ROLES.filter((role) => role !== "admin");
export const CITIZEN_ROLES = ["complainant", "respondent"];
const ALL_ROLES = Object.keys(ROLES);

const ROUTE_ROLES = {
  "/dashboard": ALL_ROLES,
  "/dashboard/users": ["admin"],
  "/dashboard/settings": ["admin"],
  "/dashboard/cases": CASE_STAFF_ROLES,
  "/dashboard/cases/register": ["secretary"],
  "/dashboard/cases/[id]": [...CASE_STAFF_ROLES, ...CITIZEN_ROLES],
  "/dashboard/cases/[id]/print": ["punong", "secretary"],
  "/dashboard/schedules": CASE_STAFF_ROLES,
  "/dashboard/lupon-members": STAFF_ROLES,
  "/dashboard/reports": ["admin", "punong", "secretary"],
  "/dashboard/audit-logs": ["admin", "punong", "secretary"],
  "/dashboard/my-cases": CITIZEN_ROLES,
  "/dashboard/notifications": ALL_ROLES,
};

export function canAccessDashboardRoute(role, route) {
  return Object.hasOwn(ROUTE_ROLES, route) && ROUTE_ROLES[route].includes(role);
}
