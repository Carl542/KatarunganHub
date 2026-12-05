import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockUpsert = vi.fn();
const mockAudit = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "system_settings") return { select: mockSelect, upsert: mockUpsert };
      if (table === "audit_logs") return { insert: mockAudit };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: settingsRouter } = await import("./settings.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/settings", settingsRouter);
  return app;
}

describe("settings routes", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockUpsert.mockReset();
    mockAudit.mockResolvedValue({ error: null });
    vi.stubEnv("TEXTBEE_API_KEY", "fixture-key");
    vi.stubEnv("TEXTBEE_DEVICE_ID", "fixture-device");
    vi.stubGlobal("fetch", vi.fn());
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); mockAudit.mockReset(); });

  it("returns settings as a flat object for the administrator", async () => {
    mockSelect.mockResolvedValue({
      data: [
        { key: "barangay_name", value: "Barangay Mabuhay" },
        { key: "barangay_address", value: "Digos City" },
        { key: "provider_key", value: "private" },
      ],
      error: null,
    });

    const res = await request(buildTestApp({ id: "a1", role: "admin" })).get("/settings");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ barangay_name: "Barangay Mabuhay", barangay_address: "Digos City" });
  });

  it("returns only the public identity fields with no auth required, from GET /settings/public", async () => {
    mockSelect.mockResolvedValue({
      data: [
        { key: "barangay_name", value: "Barangay Mabuhay" },
        { key: "barangay_address", value: "Digos City" },
        { key: "barangay_contact", value: "0917-000-0000" },
        { key: "case_number_format", value: "SHOULD-NOT-APPEAR" },
      ],
      error: null,
    });

    const res = await request(buildTestApp(null)).get("/settings/public");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      barangay_name: "Barangay Mabuhay",
      barangay_address: "Digos City",
      barangay_contact: "0917-000-0000",
    });
  });

  it("rejects PATCH for non-admin", async () => {
    const res = await request(buildTestApp({ id: "s1", role: "secretary" }))
      .patch("/settings")
      .send({ barangay_name: "New Name" });
    expect(res.status).toBe(403);
  });

  it("upserts settings for admin", async () => {
    mockUpsert.mockResolvedValue({ data: null, error: null });

    const res = await request(buildTestApp({ id: "a1", role: "admin" }))
      .patch("/settings")
      .send({ barangay_name: "New Name" });

    expect(res.status).toBe(200);
    expect(mockUpsert).toHaveBeenCalledWith([{ key: "barangay_name", value: "New Name" }]);
    expect(res.body.auditLogged).toBe(true);
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ actor_id: "a1", action: "Updated settings" }));
  });

  it("rejects invalid editable fields and access to protected configuration", async () => {
    const app = buildTestApp({ id: "a1", role: "admin" });
    for (const body of [{ seal_url: "/changed" }, { provider_key: "secret" }, { barangay_name: " " },
      { barangay_contact: "abcdef" }, { official_email: "invalid" }, { municipality: { unsafe: true } }]) {
      expect((await request(app).patch("/settings").send(body)).status).toBe(400);
    }
    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("verifies the configured device through a read-only provider call without returning credentials", async () => {
    const app = buildTestApp({ id: "a1", role: "admin" });
    const configured = await request(app).get("/settings/sms-gateway");
    expect(configured.body).toEqual({ provider: "Textbee", state: "configured" });
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { _id: "fixture-device", enabled: true, owner: "secret" } }) });
    const response = await request(app).post("/settings/sms-gateway/verify");
    expect(response.body).toEqual({ provider: "Textbee", state: "verified" });
    expect(fetch).toHaveBeenCalledWith("https://api.textbee.dev/api/v1/gateway/devices/fixture-device", expect.not.objectContaining({ method: "POST" }));
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ data: { _id: "fixture-device", enabled: false } }) });
    expect((await request(app).post("/settings/sms-gateway/verify")).status).toBe(502);
  });

  it("requires test SMS confirmation, rejects concurrent duplicates, and reports only acceptance", async () => {
    const app = buildTestApp({ id: "a1", role: "admin" });
    const send = (body) => request(app).post("/settings/test-sms").send(body);
    const payload = { phoneNumber: "09171234567", message: "Fixture test" };
    expect((await send(payload)).status).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockResolvedValue({ ok: true, json: async () => ({ data: { success: true, smsBatchId: "private-batch-id" } }) });
    const replies = await Promise.all([send({ ...payload, confirmed: true }), send({ ...payload, phoneNumber: "+639171234567", confirmed: true })]);
    expect(replies.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(replies.find(({ status }) => status === 200).body).toEqual({ accepted: true, provider: "Textbee" });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "Submitted test SMS" }));
  });

  it("verifies Semaphore account access and rejects a failed provider message in a successful HTTP response", async () => {
    vi.stubEnv("TEXTBEE_API_KEY", "");
    vi.stubEnv("SEMAPHORE_API_KEY", "fixture-semaphore");
    const app = buildTestApp({ role: "admin", id: "a1" });
    fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ account_id: 1, status: "Active", credit_balance: 10 }) });
    const verify = await request(app).post("/settings/sms-gateway/verify");
    expect(verify.body).toEqual({ provider: "Semaphore", state: "verified" });
    expect(fetch.mock.calls[0][0]).toMatch(/^https:\/\/api\.semaphore\.co\/api\/v4\/account\?/);
    fetch.mockResolvedValueOnce({ ok: true, json: async () => [{ message_id: 3, status: "Failed" }] });
    const result = await request(app).post("/settings/test-sms")
      .send({ phoneNumber: "09171234567", message: "Fixture Semaphore", confirmed: true });
    expect(result.status).toBe(502);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("reports a persisted save with an unconfirmed audit entry separately", async () => {
    mockUpsert.mockResolvedValue({ error: null });
    mockAudit.mockResolvedValue({ error: { code: "XX000" } });
    const result = await request(buildTestApp({ role: "admin" })).patch("/settings").send({ province: " Davao del Sur " });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ values: { province: "Davao del Sur" }, auditLogged: false });
  });

  it("rejects provider operations for non-Admin accounts", async () => {
    const app = buildTestApp({ role: "secretary" });
    expect((await request(app).get("/settings/sms-gateway")).status).toBe(403);
    for (const path of ["/settings/sms-gateway/verify", "/settings/test-sms"]) {
      expect((await request(app).post(path)).status).toBe(403);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
