import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/apiClient";
import NotificationsPage from "./NotificationsPage";

vi.mock("@/lib/apiClient", () => ({ apiFetch: vi.fn() }));
const profile = vi.hoisted(() => ({ role: "secretary" }));
vi.mock("@/lib/useCurrentProfile", () => ({ useCurrentProfile: () => profile }));

afterEach(() => {
  cleanup();
  profile.role = "secretary";
  apiFetch.mockReset();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("lets a Secretary browse, filter, and export notification history without management controls", async () => {
  apiFetch.mockResolvedValue({ entries: [
    ...Array.from({ length: 11 }, (_, id) => ({
      id, status: "Sent", channel: "SMS", message: "Hearing reminder", created_at: "2026-11-30T00:00:00Z",
      complaint_id: "case-1", complaint: { reference_number: "REF-001" },
    })),
    { id: 11, status: "Failed", channel: "Email", message: "Delivery failure", created_at: "2026-11-30T00:01:00Z" },
  ], nextOffset: null });
  const createObjectURL = vi.fn(() => "blob:notification-export");
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = vi.fn();
  });
  const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  render(<NotificationsPage />);
  const table = await screen.findByRole("table", { name: "Notification delivery history" });
  expect(within(table).getAllByRole("columnheader")).toHaveLength(6);
  expect(within(table).getAllByText("Hearing reminder")).toHaveLength(10);
  expect(within(table).getAllByRole("link", { name: "REF-001" })[0].getAttribute("href")).toBe("/dashboard/cases/case-1");
  fireEvent.click(screen.getByRole("button", { name: "Next page" }));
  expect(within(table).getAllByText("Hearing reminder")).toHaveLength(1);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "failure" } });
  expect(screen.getByText("1 notification")).toBeTruthy();
  expect(within(table).getByText("Delivery failure")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
  expect(createObjectURL).toHaveBeenCalledOnce();
  expect(download).toHaveBeenCalledOnce();
  expect(download.mock.instances[0].download).toMatch(/^notifications-.*\.csv$/);
  fireEvent.click(screen.getByRole("button", { name: "Reset Filters" }));
  fireEvent.change(screen.getByLabelText("Channel"), { target: { value: "Email" } });
  expect(within(table).getByText("Delivery failure")).toBeTruthy();
  expect(within(table).queryByText("Hearing reminder")).toBeNull();
  expect(screen.queryByRole("button", { name: /configure|test sms|delete|resend/i })).toBeNull();
  expect(apiFetch).toHaveBeenCalledExactlyOnceWith("/notifications/secretary?offset=0", { signal: expect.any(AbortSignal) });
});

it("renders populated Punong history and its existing summary, including safe optional fields", async () => {
  profile.role = "punong";
  apiFetch.mockResolvedValue([
    { id: "first", status: "Sent", channel: "SMS", message: "Hearing reminder", created_at: "2026-12-05T00:00:00Z" },
    { id: "second", status: "Queued", channel: "SMS", message: null },
    { id: "third", status: "Failed", channel: "SMS", message: "Sending failed", created_at: "invalid" },
    { id: "fourth", status: "constructor", channel: [], message: {}, complaint: { reference_number: {} } },
  ]);

  render(<NotificationsPage />);
  expect(screen.getByRole("status").textContent).toContain("Loading notifications");
  const table = await screen.findByRole("table");
  expect(within(table).getAllByRole("row")).toHaveLength(5);
  expect(within(table).getAllByText("Not recorded")).toHaveLength(3);
  expect(screen.getByText("25% submitted")).toBeTruthy();
  expect(screen.getByText("All Notifications").parentElement.nextElementSibling.textContent).toBe("4");
  expect(screen.getByText("Pending").parentElement.nextElementSibling.textContent).toBe("1");
  expect(apiFetch).toHaveBeenCalledExactlyOnceWith("/notifications", { signal: expect.any(AbortSignal) });
});

it("recovers Punong history from an API error and invalid response through Retry", async () => {
  profile.role = "punong";
  apiFetch.mockRejectedValueOnce(new Error("private API diagnostics"))
    .mockResolvedValueOnce({ entries: [] })
    .mockResolvedValueOnce([]);
  render(<NotificationsPage />);

  expect((await screen.findByRole("alert")).textContent).toBe("Could not load notifications.");
  expect(screen.queryByText("private API diagnostics")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect((await screen.findByRole("alert")).textContent).toBe("Could not load notifications.");
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(await screen.findByText("No notifications yet.")).toBeTruthy();
  expect(apiFetch).toHaveBeenCalledTimes(3);
});
