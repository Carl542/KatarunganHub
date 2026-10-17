import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import DashboardShell from "@/components/DashboardShell";

async function getBarangayName() {
  try {
    const apiUrl = process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) return null;

    const res = await fetch(`${apiUrl}/settings/public`, {
      cache: "no-store",
      signal: AbortSignal.timeout(1500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.barangay_name || null;
  } catch {
    return null;
  }
}

export default async function DashboardLayout({ children }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const barangayName = await getBarangayName();
  const today = new Intl.DateTimeFormat("en-PH", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "Asia/Manila",
  }).format(new Date());

  return (
    <DashboardShell role={profile.role} fullName={profile.full_name} barangayName={barangayName} today={today}>
      {children}
    </DashboardShell>
  );
}
