import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuditLogsPage from "@/app/dashboard/audit-logs/page";
import CasesPage from "@/app/dashboard/cases/page";
import CaseDetailsPage from "@/app/dashboard/cases/[id]/page";
import MyCasesPage from "@/app/dashboard/my-cases/page";
import NotificationsPage from "@/app/dashboard/notifications/page";
import ReportsPage from "@/app/dashboard/reports/page";
import SchedulesPage from "@/app/dashboard/schedules/page";
import SettingsPage from "@/app/dashboard/settings/page";
import UsersPage from "@/app/dashboard/users/page";
import RegisterCasePage from "@/app/dashboard/cases/register/page";
import LuponMembersPage from "@/app/dashboard/lupon-members/page";
import PrintPage from "@/app/dashboard/cases/[id]/print/page";
import DashboardShell from "@/components/DashboardShell";
import AdminOverview from "@/app/dashboard/AdminOverview";
import { apiFetch } from "@/lib/apiClient";
import { createClient } from "@/utils/supabase/server";

vi.mock("@/utils/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/apiClient", () => ({ apiFetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path) => { throw new Error(`Redirect to ${path}`); },
  usePathname: () => "/dashboard",
  useRouter: () => ({}),
}));

function mockSession(role, { signedIn = true, profileError = null, status = "Active" } = {}) {
  const user = { id: "verified-user", user_metadata: { role: "admin" } };
  const eq = vi.fn(() => ({
    single: async () => ({
      data: role ? { id: user.id, role, status, full_name: "Test User" } : null,
      error: profileError,
    }),
  }));
  const from = vi.fn(() => ({ select: () => ({ eq }) }));
  createClient.mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: signedIn ? user : null } }) },
    from,
  });
  return { from, eq };
}

beforeEach(() => {
  vi.clearAllMocks();
  apiFetch.mockResolvedValue([]);
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("dashboard server authorization", () => {
  it.each(["complainant", "respondent", "secretary", "punong", "lupon"])(
    "redirects %s before rendering the user administration page",
    async (role) => {
      const { eq } = mockSession(role);

      await expect(UsersPage({})).rejects.toThrow("Redirect to /dashboard");
      expect(eq).toHaveBeenCalledWith("id", "verified-user");
      expect(screen.queryByRole("button", { name: /add user/i })).toBeNull();
      expect(apiFetch).not.toHaveBeenCalled();
    },
  );

  it("renders Add User for a verified administrator", async () => {
    mockSession("admin");

    render(await UsersPage({}));

    expect(screen.getByRole("button", { name: /add user/i })).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledWith("/users");
  });

  it("renders live dashboard summaries and keeps every details link in an Admin module", async () => {
    const responses = {
      "/users": [
        { role: "admin", status: "Active" },
        { role: "lupon", status: "Inactive" },
      ],
      "/reports/summary": { total: 9, active: 7, byStatus: { "Under Mediation": 7, Closed: 2 } },
      "/audit-logs": [{ id: "log", action: "Updated settings", created_at: "2026-12-01T00:00:00Z" }],
      "/notifications": [{ id: "sms", channel: "SMS", status: "Sent", created_at: "2026-12-01T00:00:00Z" }],
    };
    apiFetch.mockImplementation(async (path) => responses[path]);
    render(<AdminOverview />);

    await screen.findByText("Updated settings");
    expect(screen.getByText("Under Mediation")).toBeTruthy();
    expect(screen.getByText("Lupon Member")).toBeTruthy();
    expect(screen.getByText("SMS · Sent")).toBeTruthy();
    for (const [label, value, path] of [
      ["Total Users", "2", "/dashboard/users"],
      ["Active Accounts", "1", "/dashboard/users"],
      ["Total Cases", "9", "/dashboard/reports"],
      ["Active Cases", "7", "/dashboard/reports"],
    ]) {
      const link = screen.getByRole("link", { name: `View details for ${label}` });
      expect(link.getAttribute("href")).toBe(path);
      expect(link.parentElement.textContent).toContain(value);
    }
    expect(screen.getByRole("link", { name: "View notifications" }).getAttribute("href")).toBe("/dashboard/notifications");
    expect(screen.getByRole("link", { name: "View all" }).getAttribute("href")).toBe("/dashboard/audit-logs");
    expect(apiFetch).not.toHaveBeenCalledWith("/schedules");
  });

  it("redirects an unauthenticated visitor before looking up a profile", async () => {
    const { from } = mockSession("admin", { signedIn: false });

    await expect(UsersPage({})).rejects.toThrow("Redirect to /login");
    expect(from).not.toHaveBeenCalled();
  });

  it("fails closed when a signed-in user's profile cannot be verified", async () => {
    mockSession("admin", { profileError: new Error("Profile lookup failed") });

    await expect(UsersPage({})).rejects.toThrow("Redirect to /access-denied");
  });

  it("preserves Secretary case registration and resident intake", async () => {
    mockSession("secretary");

    render(await RegisterCasePage({}));

    expect(screen.getByRole("heading", { name: "Official Case Registration" })).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "New Resident" })).toHaveLength(2);
  });

  it.each([CasesPage, RegisterCasePage, CaseDetailsPage, PrintPage, SchedulesPage])(
    "blocks direct administrator access to an operational page",
    async (page) => {
      mockSession("admin");
      await expect(page({ params: Promise.resolve({ id: "case-id" }) }))
        .rejects.toThrow("Redirect to /dashboard");
      expect(apiFetch).not.toHaveBeenCalled();
    },
  );

  it("denies a signed-in inactive administrator", async () => {
    mockSession("admin", { status: "Inactive" });
    await expect(UsersPage({})).rejects.toThrow("Redirect to /access-denied");
  });

  it("blocks complainants from printing official case documents", async () => {
    mockSession("complainant");

    await expect(PrintPage({ params: Promise.resolve({ id: "case-id" }) }))
      .rejects.toThrow("Redirect to /dashboard");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    ["Audit Logs", AuditLogsPage],
    ["Cases", CasesPage],
    ["Lupon Profiles", LuponMembersPage],
    ["Reports", ReportsPage],
    ["Schedules", SchedulesPage],
    ["Settings", SettingsPage],
  ])("redirects a complainant away from %s", async (_name, page) => {
    mockSession("complainant");

    await expect(page({})).rejects.toThrow("Redirect to /dashboard");
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each(["complainant", "respondent"])("preserves %s case and notification access", async (role) => {
    mockSession(role);
    const params = Promise.resolve({ id: "case-id" });

    await expect(MyCasesPage({})).resolves.toBeTruthy();
    await expect(CaseDetailsPage({ params })).resolves.toBeTruthy();
    await expect(NotificationsPage({})).resolves.toBeTruthy();
  });

  it.each([
    ["admin", true],
    ["punong", true],
    ["secretary", false],
    ["lupon", false],
  ])("renders Lupon profile management for %s only when permitted", async (role, canManage) => {
    mockSession(role);

    render(await LuponMembersPage({}));

    expect(Boolean(screen.queryByRole("button", { name: /^(Add|Register) Lupon Profile$/ }))).toBe(canManage);
    expect(apiFetch).toHaveBeenCalledWith("/lupon-profiles");
  });

  it.each([
    ["admin", "User Accounts", "Register Case"],
    ["secretary", "Register Case", "User Accounts"],
    ["complainant", "My Cases", "User Accounts"],
  ])("shows %s only their authorized navigation links", (role, visible, hidden) => {
    render(<DashboardShell role={role} fullName="Test User" />);

    expect(screen.getByRole("link", { name: visible })).toBeTruthy();
    expect(screen.queryByRole("link", { name: hidden })).toBeNull();
  });
});
