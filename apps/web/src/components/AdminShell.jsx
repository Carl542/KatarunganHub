"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import Icon from "./Icon";
import "./admin-portal.css";

const ADMIN_NAV_ICONS = {
  "/dashboard/lupon-members": "user-check",
  "/dashboard/reports": "file-text",
};

function AdminNavigation({ navItems, pathname, barangayName, collapsed, onClose, onSignOut }) {
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  async function signOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await onSignOut();
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="admin-navigation" data-collapsed={collapsed}>
      <div className="admin-brand">
        <BrandMark size={collapsed ? 40 : 64} />
        {!collapsed && (
          <div>
            <div className="font-display text-xl font-semibold">KatarunganHub</div>
            <div className="mt-1 text-sm text-white/75">{barangayName || "Quirino District, Purok 3"}</div>
          </div>
        )}
        {onClose && (
          <button type="button" className="admin-button admin-button-sidebar admin-icon-button absolute right-2 top-2" onClick={onClose} aria-label="Close navigation">
            <Icon name="close" />
          </button>
        )}
      </div>
      <nav aria-label="Primary" className="admin-nav-links">
        {navItems.map(({ label, path, icon }) => (
          <Link
            key={path}
            href={path}
            className="admin-button admin-button-sidebar admin-nav-link"
            aria-current={pathname === path ? "page" : undefined}
            aria-label={collapsed ? label : undefined}
            title={collapsed ? label : undefined}
            onNavigate={onClose}
          >
            <Icon name={ADMIN_NAV_ICONS[path] || icon} />
            {!collapsed && <span>{label}</span>}
          </Link>
        ))}
      </nav>
      <div className="admin-sign-out">
        <button type="button" onClick={signOut} disabled={signingOut} aria-busy={signingOut} aria-label={signingOut ? "Signing out" : "Sign Out"} title={collapsed ? "Sign Out" : undefined} className="admin-button admin-button-sidebar w-full">
          <Icon name={signingOut ? "refresh-cw" : "log-out"} className={signingOut ? "motion-safe:animate-spin" : undefined} />
          {!collapsed && <span>{signingOut ? "Signing out…" : "Sign Out"}</span>}
        </button>
        {signOutError && <p role="alert" className="px-1 pt-2 text-xs text-red-200">Sign out failed. Try again.</p>}
      </div>
    </div>
  );
}

export default function AdminShell({ navItems, pathname, fullName, initials, roleLabel, barangayName, today, onSignOut, assistant, children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawer = useRef(null);
  const desktopToggle = useRef(null);
  const currentPage = navItems.find(({ path }) => path === pathname)?.label || "Dashboard";
  const navigation = { navItems, pathname, barangayName, onSignOut };

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    function closeOnDesktop(event) {
      if (event.matches && drawer.current?.open) {
        drawer.current.close();
        desktopToggle.current?.focus();
      }
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  function openDrawer() {
    drawer.current.showModal();
    setDrawerOpen(true);
  }

  function closeDrawer() {
    drawer.current?.close();
  }

  return (
    <div className="admin-portal" data-sidebar-collapsed={collapsed}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <aside id="admin-desktop-navigation" className="admin-desktop-nav print:hidden">
        <AdminNavigation {...navigation} collapsed={collapsed} />
      </aside>
      <dialog
        id="admin-mobile-navigation"
        ref={drawer}
        className="admin-drawer print:hidden"
        aria-label="KatarunganHub navigation"
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}
      >
        <AdminNavigation {...navigation} onClose={closeDrawer} />
      </dialog>
      <div className="admin-workspace">
        <header className="admin-header print:hidden">
          <div className="admin-header-leading">
            <button type="button" className="admin-button admin-button-secondary admin-icon-button admin-mobile-toggle" onClick={openDrawer} aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={drawerOpen} aria-controls="admin-mobile-navigation">
              <Icon name="menu" />
            </button>
            <button type="button" ref={desktopToggle} className="admin-button admin-button-secondary admin-icon-button admin-desktop-toggle" onClick={() => setCollapsed((previous) => !previous)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed} aria-controls="admin-desktop-navigation">
              <Icon name={collapsed ? "chevron-right" : "chevron-left"} />
            </button>
            <nav aria-label="Breadcrumb" className="admin-breadcrumb">
              {pathname !== "/dashboard" && <>
                <Link href="/dashboard">Dashboard</Link>
                <Icon name="chevron-right" className="size-3 shrink-0" />
              </>}
              <span aria-current="page">{currentPage}</span>
            </nav>
          </div>
          <div className="admin-header-actions">
            {today && <span className="admin-header-date"><Icon name="calendar" className="size-4 shrink-0" />{today}</span>}
            <div className="admin-identity">
              <span className="admin-avatar font-display" aria-hidden="true">{initials}</span>
              <div className="min-w-0">
                <p className="truncate font-semibold" title={fullName}>{fullName}</p>
                <p className="text-xs text-foreground-muted">{roleLabel}</p>
              </div>
            </div>
            {assistant}
          </div>
        </header>
        <main id="main-content" tabIndex={-1} className="admin-main">
          <div className="admin-main-inner">{children}</div>
        </main>
      </div>
    </div>
  );
}
