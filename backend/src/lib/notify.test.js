import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const mockInsert = vi.fn();
const mockNotificationsUpdate = vi.fn();
const mockProfilesSelect = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "notifications") return { insert: mockInsert, update: mockNotificationsUpdate };
      if (table === "profiles") return { select: mockProfilesSelect };
      return {};
    },
  }),
}));

const { notify } = await import("./notify.js");

describe("notify", () => {
  beforeEach(() => {
    mockInsert.mockReset();
    mockNotificationsUpdate.mockReset();
    mockProfilesSelect.mockReset();
    mockInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "n1" }, error: null }),
      }),
    });
    mockNotificationsUpdate.mockReturnValue({ eq: () => Promise.resolve({ data: null, error: null }) });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true, json: async () => [{ status: "Sent" }] })));
    process.env.SEMAPHORE_API_KEY = "test-key";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SEMAPHORE_API_KEY;
  });

  it("inserts a queued notification with the given fields", async () => {
    mockProfilesSelect.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { phone_number: null }, error: null }) }),
    });

    await notify({ recipientId: "u1", complaintId: "case-1", message: "Case updated" });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient_id: "u1",
        complaint_id: "case-1",
        message: "Case updated",
        channel: "SMS",
        status: "Queued",
      })
    );
  });

  it("respects an explicit channel and skips SMS sending for non-SMS channels", async () => {
    await notify({ recipientId: "u1", complaintId: "case-1", message: "x", channel: "In-app" });

    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ channel: "In-app" }));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not throw when the recipient is missing", async () => {
    await expect(notify({ recipientId: null, complaintId: "case-1", message: "x" })).resolves.not.toThrow();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("sends an SMS via Semaphore when the recipient has a phone number", async () => {
    mockProfilesSelect.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { phone_number: "09171234567" }, error: null }) }),
    });

    await notify({ recipientId: "u1", complaintId: "case-1", message: "Case updated" });

    expect(fetch).toHaveBeenCalledWith(
      "https://api.semaphore.co/api/v4/messages",
      expect.objectContaining({ method: "POST" })
    );
    const body = fetch.mock.calls[0][1].body;
    expect(body.get("apikey")).toBe("test-key");
    expect(body.get("number")).toBe("09171234567");
    expect(body.get("message")).toBe("Case updated");
    expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: "CarrierSent" });
  });

  it.each([["Queued", "Queued"], ["Pending", "Queued"], ["Refunded", "Failed"], ["Failed", "Failed"], ["Delivered", "Unverified"]])(
    "uses Semaphore payload state %s rather than HTTP acceptance",
    async (providerStatus, storedStatus) => {
      mockProfilesSelect.mockReturnValue({ eq: () => ({ single: async () => ({ data: { phone_number: "09171234567" } }) }) });
      fetch.mockResolvedValue({ ok: true, json: async () => [{ status: providerStatus }] });
      await notify({ recipientId: "u1", message: "Fixture" });
      expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: storedStatus });
    },
  );

  it("marks the notification Failed when the recipient has no phone number", async () => {
    mockProfilesSelect.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { phone_number: null }, error: null }) }),
    });

    await notify({ recipientId: "u1", complaintId: "case-1", message: "x" });

    expect(fetch).not.toHaveBeenCalled();
    expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: "Failed" });
  });

  it("marks the notification Failed when the Semaphore request fails", async () => {
    mockProfilesSelect.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { phone_number: "09171234567" }, error: null }) }),
    });
    fetch.mockResolvedValue({ ok: false });

    await notify({ recipientId: "u1", complaintId: "case-1", message: "x" });

    expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: "Failed" });
  });

  it("records uncertainty when the request ends without a provider response", async () => {
    mockProfilesSelect.mockReturnValue({ eq: () => ({ single: async () => ({ data: { phone_number: "09171234567" } }) }) });
    fetch.mockRejectedValue(new Error("Connection timed out"));
    await notify({ recipientId: "u1", message: "Fixture" });
    expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: "Unverified" });
  });

  it("skips SMS sending entirely when SEMAPHORE_API_KEY is not configured", async () => {
    delete process.env.SEMAPHORE_API_KEY;

    await notify({ recipientId: "u1", complaintId: "case-1", message: "x" });

    expect(mockProfilesSelect).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends an SMS via Textbee.dev when TEXTBEE_API_KEY and TEXTBEE_DEVICE_ID are configured", async () => {
    delete process.env.SEMAPHORE_API_KEY;
    process.env.TEXTBEE_API_KEY = "textbee-test-key";
    process.env.TEXTBEE_DEVICE_ID = "device-123";

    mockProfilesSelect.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { phone_number: "09171234567" }, error: null }) }),
    });

    await notify({ recipientId: "u1", complaintId: "case-1", message: "Hello via Textbee" });

    expect(fetch).toHaveBeenCalledWith(
      "https://api.textbee.dev/api/v1/gateway/devices/device-123/send-sms",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "x-api-key": "textbee-test-key",
          "Content-Type": "application/json",
        }),
        body: JSON.stringify({
          recipients: ["09171234567"],
          message: "Hello via Textbee",
        }),
      })
    );
    expect(mockNotificationsUpdate).toHaveBeenCalledWith({ status: "Submitted" });

    delete process.env.TEXTBEE_API_KEY;
    delete process.env.TEXTBEE_DEVICE_ID;
  });
});
