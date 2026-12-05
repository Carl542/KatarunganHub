import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();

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

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/notifications");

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
