"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import BrandMark from "./BrandMark";
import DashboardFrame from "./DashboardFrame";
import { canAccessDashboardRoute } from "@/lib/dashboardPermissions";
import { ROLES, NAV_BY_ROLE } from "@/lib/roles";

const KatarunganAIChatbot = dynamic(() => import("./KatarunganAIChatbot"), {
  ssr: false,
});

function initialsFor(fullName) {
  return (fullName || "")
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function DashboardShell({ role, fullName, barangayName, today, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const hasPortal = Object.hasOwn(NAV_BY_ROLE, role);
  const navItems = hasPortal ? NAV_BY_ROLE[role].filter(({ path }) => canAccessDashboardRoute(role, path)) : [];
  const [assistantLoaded, setAssistantLoaded] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // The existing dashboard shell already offers the assistant to every configured role.
  const assistant = hasPortal ? (
    assistantLoaded ? <KatarunganAIChatbot initialOpen docked /> : (
      <button type="button" className="admin-button admin-button-secondary px-2! sm:px-3!" onClick={() => setAssistantLoaded(true)} aria-label="Open KatarunganAI Legal Assistant">
        <BrandMark size={24} />
        <span className="hidden lg:inline">KatarunganAI</span>
      </button>
    )
  ) : null;

  return (
    <DashboardFrame
      pathname={pathname}
      navItems={navItems}
      fullName={fullName}
      initials={initialsFor(fullName)}
      roleLabel={ROLES[role]}
      role={role}
      barangayName={barangayName}
      today={today}
      onSignOut={handleSignOut}
      assistant={assistant}
    >
      {children}
    </DashboardFrame>
  );
}
