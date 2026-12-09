import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { formatHearingNotificationDate } from "../lib/notificationDate.js";

const mockSelect = vi.fn();

vi.mock("../middleware/luponAccess.js", () => ({ luponCaseIds: async () => ["owned-case"] }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "notifications") return { select: mockSelect };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: notificationsRouter } = await import("./notifications.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/notifications", notificationsRouter);
  return app;
}

describe("GET /notifications", () => {
  beforeEach(() => {
    mockSelect.mockReset();
  });

  it("scopes to recipient_id for complainant/respondent", async () => {
    const mockEq = vi.fn().mockReturnValue({
      order: () => Promise.resolve({ data: [{ id: "n1" }], error: null }),
    });
    mockSelect.mockReturnValue({ eq: mockEq });

    const res = await request(buildTestApp({ id: "u1", role: "complainant" })).get("/notifications");

    expect(res.status).toBe(200);
    expect(mockEq).toHaveBeenCalledWith("recipient_id", "u1");
  });

  it("returns all notifications for staff roles", async () => {
    mockSelect.mockReturnValue({
      order: () => Promise.resolve({ data: [{ id: "n1" }, { id: "n2" }], error: null }),
    });

    const res = await request(buildTestApp({ id: "pb-1", role: "punong" })).get("/notifications");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it("blocks all non-admin roles from the monitoring endpoint", async () => {
    for (const role of ["punong", "secretary", "lupon", "complainant", "respondent"]) {
      expect((await request(buildTestApp({ role })).get("/notifications/admin")).status).toBe(403);
    }
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("projects masked SMS records, distinguishes evidence, and keeps notifications with the same message", async () => {
    const row = {
      message: "<script>secret()</script><b>Reminder</b> +63 917 123 4567 email@fixture.test",
      complaint: { reference_number: "REF-1", title: "Private title" },
      recipient: { phone_number: "09171234567", role: "respondent", full_name: "Private name" },
    };
    const range = vi.fn().mockResolvedValue({ data: ["Sent", "Submitted", "CarrierSent", "Queued", "Failed", "Delivered"]
      .map((status, index) => ({ ...row, id: String(index), status })), error: null });
    const lookup = { ilike: vi.fn(() => lookup), order: () => lookup, range };
    mockSelect.mockReturnValue(lookup);
    const res = await request(buildTestApp({ role: "admin" })).get("/notifications/admin?offset=250");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(lookup.ilike).toHaveBeenCalledWith("channel", "sms");
    expect(range).toHaveBeenCalledWith(250, 499);
    expect(res.body.entries.map(({ status }) => status)).toEqual(["Sent", "Sent", "Sent", "Pending", "Failed", "Unverified"]);
    expect(res.body.entries[0]).toMatchObject({
      message: "Reminder [number hidden] [email hidden]", recipientRole: "respondent",
      maskedContact: "•••• 4567", complaint: { reference_number: "REF-1" },
    });
    expect(JSON.stringify(res.body)).not.toMatch(/Private|09171234567|email@fixture|secret\(\)/);
  });
});

describe("Secretary notification monitoring", () => {
  const secretary = buildTestApp({ role: "secretary" });
  const base = {
    id: "message-1", channel: "SMS", complaint_id: "case-1",
    complaint: { reference_number: "REF-1", title: "private case title" },
    message: "<b>Same reminder</b> +639171234567 email@fixture.test API key=private-key Bearer private-token",
    recipient_id: "private-recipient-id",
    recipient: { role: "respondent", phone_number: "09171234567", full_name: "private name" },
    provider_error: "private provider error",
  };
  let query;

  beforeEach(() => {
    const data = [
      { ...base, status: "Submitted" },
      { ...base, id: "message-2", status: "CarrierSent",
        recipient: { role: "complainant", phone_number: "09171234568" } },
      { ...base, id: "failed", status: "Failed" },
      { ...base, id: "pending", status: "Queued" },
      { ...base, id: "unverified", status: "Delivered" },
      { ...base, id: "system", complaint: null, complaint_id: null, status: "Sent" },
    ];
    query = {
      order: vi.fn(() => query),
      range: vi.fn().mockResolvedValue({ data, error: null }),
      then: (resolve) => resolve({ data, error: null }),
    };
    mockSelect.mockReset().mockReturnValue(query);
  });

  it("returns privacy-safe case notifications without combining matching message text", async () => {
    const response = await request(secretary).get("/notifications/secretary?offset=250");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("complaints!inner"));
    expect(query.range).toHaveBeenCalledWith(250, 499);
    expect(query.order.mock.calls.map(([column]) => column)).toEqual(["created_at", "id"]);
    expect(response.body.entries.map(({ status }) => status)).toEqual(["Sent", "Sent", "Failed", "Pending", "Unverified"]);
    const [submitted, carrier, failed] = response.body.entries;
    expect(submitted.message).toBe(carrier.message);
    expect(submitted.deliveryDetail).toContain("gateway accepted");
    expect(carrier.deliveryDetail).toContain("handoff to the carrier");
    expect(failed.deliveryDetail).toContain("specific failure reason was not stored");
    expect(submitted.maskedContact).toContain("4567");
    expect(carrier.maskedContact).toContain("4568");
    expect(response.text).not.toMatch(/private.?|09171234567|email@fixture|"id":"system"|recipient_id/);
  });

  it("restricts the legacy Secretary endpoint to the same case scope", async () => {
    const response = await request(secretary).get("/notifications");
    expect(response.status).toBe(200);
    expect(response.body.map(({ status }) => status)).toEqual(["Sent", "Sent", "Failed", "Queued", "Unverified"]);
    expect(response.text).not.toMatch(/private.?|09171234567|"id":"system"/);
  });

  it("blocks other roles and unsupported writes", async () => {
    for (const role of ["admin", "punong", "lupon", "complainant", "respondent"]) {
      expect((await request(buildTestApp({ role })).get("/notifications/secretary")).status).toBe(403);
    }
    for (const method of ["post", "patch", "delete"]) {
      expect((await request(secretary)[method]("/notifications/secretary")).status).toBe(404);
    }
  });

  it("handles invalid offsets and reports sanitized API errors", async () => {
    expect((await request(secretary).get("/notifications/secretary?offset=-1")).status).toBe(400);
    query.range.mockResolvedValue({ error: { message: "internal provider detail" } });
    const response = await request(secretary).get("/notifications/secretary");
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: "Could not load notifications." });
  });
});

it("formats new hearing message times in Asia/Manila across midnight", () => {
  const formatted = formatHearingNotificationDate("2026-12-04T16:05:00Z");
  expect(formatted).toMatch(/Dec 5, 2026.*12:05\s*AM/i);
  expect(formatted).not.toContain("T16:05");
});


describe("Lupon personal notification history", () => {
  it("scopes by authenticated recipient and SMS, protects case references and contact information", async () => {
    const row = { id: "one", complaint_id: "owned-case", complaint: { reference_number: "OWN-1" },
      status: "CarrierSent", message: "Hearing at the hall. Call +639171234567 or use API key=private-key.",
      recipient_id: "private-id", phone_number: "private-contact" };
    const query = {
      eq: vi.fn(() => query), ilike: vi.fn(() => query), order: vi.fn(() => query),
      range: vi.fn().mockResolvedValue({ data: [row, { ...row, id: "hidden", complaint_id: "former-case" },
        { ...row, id: "unknown", status: "Delivered" }], error: null }),
    };
    mockSelect.mockReturnValue(query);
    const app = buildTestApp({ id: "member-id", role: "lupon" });
    const response = await request(app).get("/notifications?recipient_id=another");
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(query.eq).toHaveBeenCalledWith("recipient_id", "member-id");
    expect(query.ilike).toHaveBeenCalledWith("channel", "sms");
    expect(response.body.map(({ id, status }) => [id, status])).toEqual([["one", "Sent"], ["unknown", "Unverified"]]);
    expect(response.body[0].deliveryDetail).toContain("Handset delivery is unconfirmed");
    expect(response.text).not.toMatch(/639171234567|private-|former-case/);
    expect((await request(app).get("/notifications/one")).status).toBe(404);
    expect((await request(app).get("/notifications/admin")).status).toBe(403);
    expect((await request(app).get("/notifications/secretary")).status).toBe(403);
  });
});

describe("Punong notification monitoring", () => {
  const app = buildTestApp({ role: "punong" });
  const rows = [
    { id: "a", channel: "sms", status: "Submitted", recipient_id: "private-recipient-one",
      message: "Hearing reminder +639175551234 https://private.example api_key=fixture-secret",
      recipient: { role: "complainant", phone_number: "09175551234", full_name: "Private name" },
      complaint_id: "case-a", complaint: { reference_number: "REF-001", notes: "Private case notes" } },
    { id: "b", channel: "SMS", status: "CarrierSent", message: "Hearing reminder",
      recipient: { role: "respondent", phone_number: "09175551235" }, complaint_id: "case-a" },
    { id: "c", channel: "Email", status: "Delivered", message: null, complaint_id: null },
    { id: "d", channel: "SMS", status: "Queued" },
    { id: "e", channel: "SMS", status: "Failed" },
  ];

  beforeEach(() => mockSelect.mockReset());

  it("preserves existing unlinked and mixed-channel scope, distinct recipients, and delivery evidence", async () => {
    const range = vi.fn().mockResolvedValue({ data: rows, error: null });
    const lookup = { order: vi.fn(() => lookup), range };
    mockSelect.mockReturnValue(lookup);
    const res = await request(app).get("/notifications/punong?offset=250");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(range).toHaveBeenCalledWith(250, 499);
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("complaint:complaints(reference_number)"));
    expect(res.body.entries.map(({ id, status }) => [id, status])).toEqual([
      ["a", "Sent"], ["b", "Sent"], ["c", "Unverified"], ["d", "Pending"], ["e", "Failed"],
    ]);
    expect(res.body.entries[0]).toMatchObject({
      channel: "SMS", maskedContact: "\u2022\u2022\u2022\u2022 1234", recipientRole: "complainant",
      message: "Hearing reminder [number hidden] [link hidden] [credential hidden]",
      complaint: { reference_number: "REF-001" },
    });
    expect(res.body.entries[0].deliveryDetail).toContain("handset delivery are unconfirmed");
    expect(res.body.entries[1].recipientRole).toBe("respondent");
    expect(res.body.entries[2]).toMatchObject({ channel: "Email", message: "", complaint_id: null });
    expect(res.text).not.toMatch(/fixture-secret|private-recipient|Private case notes|Private name|09175551234/);
  });

  it("masks the legacy route and rejects unauthorized roles and writes", async () => {
    mockSelect.mockReturnValue({ order: () => Promise.resolve({ data: rows, error: null }) });
    const legacy = await request(app).get("/notifications");
    expect(legacy.body).toHaveLength(5);
    expect(legacy.body[3].status).toBe("Queued");
    expect(legacy.text).not.toMatch(/fixture-secret|private-recipient|639175551234/);
    for (const role of ["admin", "secretary", "lupon", "complainant", "respondent"]) {
      expect((await request(buildTestApp({ role })).get("/notifications/punong")).status).toBe(403);
    }
    for (const method of ["post", "patch", "delete"]) {
      expect((await request(app)[method]("/notifications/punong")).status).toBe(404);
    }
  });
});
