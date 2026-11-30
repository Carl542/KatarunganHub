"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import Icon from "./Icon";
import BrandMark from "./BrandMark";
import AdminShell from "./AdminShell";
import { ROLES, NAV_BY_ROLE } from "@/lib/roles";

const KatarunganAIChatbot = dynamic(() => import("./KatarunganAIChatbot"), {
  ssr: false,
});

function initialsFor(fullName) {
  return (fullName || "")
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function DashboardShell({ role, fullName, barangayName, today, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const navItems = NAV_BY_ROLE[role] || [];
  const [assistantLoaded, setAssistantLoaded] = useState(false);

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  if (role === "admin") {
    return (
      <AdminShell
        pathname={pathname}
        navItems={navItems}
        fullName={fullName}
        initials={initialsFor(fullName)}
        roleLabel={ROLES[role]}
        barangayName={barangayName}
        today={today}
        onSignOut={handleSignOut}
        assistant={assistantLoaded ? (
          <KatarunganAIChatbot initialOpen docked />
        ) : (
          <button type="button" className="admin-button admin-button-secondary px-2! sm:px-3!" onClick={() => setAssistantLoaded(true)} aria-label="Open KatarunganAI Legal Assistant">
            <BrandMark size={24} />
            <span className="hidden lg:inline">KatarunganAI</span>
          </button>
        )}
      >
        {children}
      </AdminShell>
    );
  }

  return (
    <div className="min-h-screen flex">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <aside className="w-64 bg-sidebar text-white flex flex-col print:hidden">
        <div className="flex flex-col items-center text-center gap-2 px-4 pt-8 pb-6 border-b border-brass/20">
          <BrandMark size={72} />
          <div className="leading-tight">
            <span className="font-display text-lg font-semibold tracking-wide block">KatarunganHub</span>
            {barangayName && <span className="text-xs text-white/60 block mt-0.5">{barangayName}</span>}
          </div>
        </div>
        <nav aria-label="Primary" className="flex-1 px-2 pt-4 pb-2">
          {navItems.map((item) => {
            const isActive = pathname === item.path;
            return (
              <Link
                key={item.path}
                href={item.path}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-3 px-3 min-h-11 py-2 mb-1 border-l-[3px] focus-visible:outline focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-2 ${
                  isActive
                    ? "border-brass bg-white/[0.06] text-white"
                    : "border-transparent text-white/75 hover:bg-white/[0.04] hover:text-white"
                }`}
              >
                <Icon name={item.icon} className="w-5 h-5 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 px-3 min-h-11 py-4 border-t border-brass/20 hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-[-2px]"
        >
          <Icon name="log-out" className="w-5 h-5 shrink-0" />
          Sign Out
        </button>
      </aside>

      <div className="flex-1 flex flex-col">
        <header
          role="banner"
          className="h-16 bg-white/90 border-b border-brass/30 flex items-center justify-between px-6 print:hidden"
        >
          <span className="text-xs tracking-[0.14em] uppercase text-foreground-muted">
            <Link href="/dashboard" className="text-primary hover:underline">
              Home
            </Link>{" "}
            / Dashboard
          </span>
          <div className="flex items-center gap-4">
            {today && <span className="text-sm text-foreground-muted hidden sm:inline">{today}</span>}
            <div
              className="w-9 h-9 rounded-full bg-primary-light text-primary font-display font-semibold flex items-center justify-center text-sm"
              aria-hidden="true"
            >
              {initialsFor(fullName)}
            </div>
            <div>
              <p className="font-medium leading-tight">{fullName}</p>
              <p className="text-sm text-foreground-muted leading-tight">{ROLES[role]}</p>
            </div>
          </div>
        </header>
        <main id="main-content" tabIndex="-1" className="flex-1 p-6 print:p-0">
          {children}
        </main>
      </div>
      {assistantLoaded ? (
        <KatarunganAIChatbot initialOpen />
      ) : (
        <button
          type="button"
          onClick={() => setAssistantLoaded(true)}
          aria-label="Open KatarunganAI Legal Assistant"
          className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 bg-[#0b2545] text-white rounded-full px-3.5 py-2.5 sm:px-4 sm:py-3 shadow-xl hover:scale-105 transition-transform flex items-center gap-2.5 sm:gap-3 border border-white/25 print:hidden"
        >
          <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/15 border border-white/30 flex items-center justify-center shrink-0">
            <BrandMark size={20} />
          </span>
          <span className="flex flex-col items-start text-left">
            <span className="text-xs sm:text-sm font-bold tracking-tight text-white font-display">KatarunganAI</span>
            <span className="text-[10px] sm:text-[11px] text-blue-100/90 font-medium">R.A. 7160 Legal Assistant</span>
          </span>
        </button>
      )}
    </div>
  );
}
