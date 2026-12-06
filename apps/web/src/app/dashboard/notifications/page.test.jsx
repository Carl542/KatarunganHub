import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/apiClient";
import NotificationsPage from "./NotificationsPage";

vi.mock("@/lib/apiClient", () => ({ apiFetch: vi.fn() }));
vi.mock("@/lib/useCurrentProfile", () => ({ useCurrentProfile: () => ({ role: "secretary" }) }));

afterEach(() => {
  cleanup();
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
