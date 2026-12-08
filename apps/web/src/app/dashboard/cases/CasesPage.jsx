"use client";

import { useCurrentProfile } from "@/lib/useCurrentProfile";
import LuponCaseRecords from "./LuponCaseRecords";
import PunongCaseRecords from "./PunongCaseRecords";
import SecretaryCaseRecords from "./SecretaryCaseRecords";

export default function CasesPage() {
  const profile = useCurrentProfile();
  if (profile?.role === "lupon") return <LuponCaseRecords />;
  if (profile?.role === "secretary") return <SecretaryCaseRecords />;
  return profile?.role === "punong" ? <PunongCaseRecords /> : null;
}
