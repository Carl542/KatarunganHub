"use client";

import { useCurrentProfile } from "@/lib/useCurrentProfile";
import AdminAuditLogs from "./AdminAuditLogs";
import PunongAuditLogs from "./PunongAuditLogs";
import SecretaryAuditLogs from "./SecretaryAuditLogs";

export default function AuditLogsPage() {
  const profile = useCurrentProfile();
  if (!profile) return <p role="status">Loading audit logs&hellip;</p>;
  if (profile.role === "secretary") return <SecretaryAuditLogs />;
  if (profile.role === "admin") return <AdminAuditLogs />;
  return profile.role === "punong" ? <PunongAuditLogs /> : null;
}
