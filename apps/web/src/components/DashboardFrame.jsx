"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import Icon from "./Icon";
import SecretaryAccountMenu from "./SecretaryAccountMenu";
import "./admin-portal.css";

const NAV_ICONS = {
  "/dashboard/lupon-members": "user-check",
  "/dashboard/reports": "file-text",
};

function DashboardNavigation({ navItems, pathname, activePath, barangayName, collapsed, onClose, onSignOut }) {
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
            aria-current={activePath === path ? (pathname === path ? "page" : "location") : undefined}
            aria-label={collapsed ? label : undefined}
            title={collapsed ? label : undefined}
            onNavigate={onClose}
          >
            <Icon name={NAV_ICONS[path] || icon} />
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

function currentNavItem(navItems, pathname) {
  return navItems.reduce((best, item) => {
    const matches = pathname === item.path || (item.path !== "/dashboard" && pathname.startsWith(`${item.path}/`));
    return matches && (!best || item.path.length > best.path.length) ? item : best;
  }, null);
}

export default function DashboardFrame({ navItems, pathname, fullName, initials, roleLabel, role, barangayName, today, onSignOut, assistant, children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toggleHintDismissed, setToggleHintDismissed] = useState(false);
  const portal = useRef(null);
  const drawer = useRef(null);
  const desktopToggle = useRef(null);
  const activeItem = currentNavItem(navItems, pathname);
  const assignedDetails = ["secretary", "lupon"].includes(role) && /^\/dashboard\/cases\/(?!register$)[^/]+$/.test(pathname);
  const currentPage = assignedDetails ? "Case Details" : activeItem?.label ?? (pathname.startsWith("/dashboard/cases/") ? "Case Details" : "Dashboard");
  const navigation = { navItems, pathname, activePath: activeItem?.path, barangayName, onSignOut };
  const toggleLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  useEffect(() => {
    const shell = portal.current;
    const viewport = window.visualViewport;

    function fitToViewport() {
      const visibleHeight = viewport?.scale === 1 ? viewport.height : window.innerHeight;
      const height = Math.min(visibleHeight, window.innerHeight, document.documentElement.clientHeight);
      if (height > 0) shell.style.setProperty("--admin-visible-height", `${height}px`);
    }

    fitToViewport();
    window.addEventListener("resize", fitToViewport);
    viewport?.addEventListener("resize", fitToViewport);
    return () => {
      window.removeEventListener("resize", fitToViewport);
      viewport?.removeEventListener("resize", fitToViewport);
    };
  }, []);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 64rem)");
    function closeOnDesktop(event) {
      if (event.matches && drawer.current?.open) {
        drawer.current.close();
        desktopToggle.current?.focus();
      }
    }
    function dismissToggleHint(event) {
      if (event.key === "Escape" && desktopToggle.current?.parentElement?.matches(":hover, :focus-within")) {
        setToggleHintDismissed(true);
      }
    }
    desktop.addEventListener("change", closeOnDesktop);
    window.addEventListener("keydown", dismissToggleHint);
    return () => {
      desktop.removeEventListener("change", closeOnDesktop);
      window.removeEventListener("keydown", dismissToggleHint);
    };
  }, []);

  function openDrawer() {
    drawer.current.showModal();
    setDrawerOpen(true);
  }

  function closeDrawer() {
    drawer.current?.close();
  }

  return (
    <div ref={portal} className="admin-portal" data-sidebar-collapsed={collapsed}>
      <a href="#main-content" className="skip-link">Skip to main content</a>
      <aside id="admin-desktop-navigation" className="admin-desktop-nav print:hidden">
        <DashboardNavigation {...navigation} collapsed={collapsed} />
      </aside>
      <dialog
        id="admin-mobile-navigation"
        ref={drawer}
        className="admin-drawer print:hidden"
        aria-label="KatarunganHub navigation"
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) closeDrawer(); }}
      >
        <DashboardNavigation {...navigation} onClose={closeDrawer} />
      </dialog>
      <div className="admin-workspace">
        <header className="admin-header print:hidden">
          <div className="admin-header-leading">
            <button type="button" className="admin-button admin-button-secondary admin-icon-button admin-mobile-toggle" onClick={openDrawer} aria-label="Open navigation" aria-haspopup="dialog" aria-expanded={drawerOpen} aria-controls="admin-mobile-navigation">
              <Icon name="menu" />
            </button>
            <div className="admin-desktop-toggle" data-hint-dismissed={toggleHintDismissed} onPointerEnter={() => setToggleHintDismissed(false)}>
              <button
                type="button"
                ref={desktopToggle}
                className="admin-button admin-button-secondary admin-icon-button"
                onClick={() => setCollapsed((previous) => !previous)}
                onFocus={() => setToggleHintDismissed(false)}
                aria-label={toggleLabel}
                aria-expanded={!collapsed}
                aria-controls="admin-desktop-navigation"
              >
                <Icon name={collapsed ? "panel-left-open" : "panel-left-close"} />
              </button>
              <span className="admin-toggle-tooltip" aria-hidden="true">{toggleLabel}</span>
            </div>
            <nav aria-label="Breadcrumb" className="admin-breadcrumb">
              {pathname !== "/dashboard" && <>
                <Link href="/dashboard">Dashboard</Link>
                <Icon name="chevron-right" className="size-3 shrink-0" />
              </>}
              {assignedDetails && <><Link href="/dashboard/cases">{role === "lupon" ? "Assigned Cases" : "Cases"}</Link><Icon name="chevron-right" className="size-3 shrink-0" /></>}
              <span aria-current="page">{currentPage}</span>
            </nav>
          </div>
          <div className="admin-header-actions">
            {today && <span className="admin-header-date"><Icon name="calendar" className="size-4 shrink-0" />{today}</span>}
            {["secretary", "lupon"].includes(role) ? <SecretaryAccountMenu {...{ fullName, initials, roleLabel, pathname }} /> : <div className="admin-identity">
              <span className="admin-avatar font-display" aria-hidden="true">{initials}</span>
              <div className="min-w-0">
                <p className="truncate font-semibold" title={fullName}>{fullName}</p>
                <p className="text-xs text-foreground-muted">{roleLabel}</p>
              </div>
            </div>}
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
