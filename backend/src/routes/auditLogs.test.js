import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "audit_logs") return { select: mockSelect };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: auditLogsRouter } = await import("./auditLogs.js");

function buildTestApp(user) {
  const app = express();
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/audit-logs", auditLogsRouter);
  return app;
}

describe("GET /audit-logs", () => {
  beforeEach(() => {
    mockSelect.mockReset();
  });

  it("rejects citizen roles", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" })).get("/audit-logs");
    expect(res.status).toBe(403);
  });

  it("lists audit logs for staff, newest first", async () => {
    mockSelect.mockReturnValue({
      order: () => Promise.resolve({ data: [{ id: "a1" }, { id: "a2" }], error: null }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "punong" })).get("/audit-logs");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it("joins the actor's profile so the actor's name is available", async () => {
    mockSelect.mockReturnValue({
      order: () =>
        Promise.resolve({
          data: [{ id: "a1", actor_id: "u1", actor: { full_name: "Ana Reyes" } }],
          error: null,
        }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "punong" })).get("/audit-logs");

    expect(res.status).toBe(200);
    expect(res.body[0].actor.full_name).toBe("Ana Reyes");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("profiles"));
  });

  it("joins the linked complaint's reference number", async () => {
    mockSelect.mockReturnValue({
      order: () =>
        Promise.resolve({
          data: [{ id: "a1", complaint_id: "case-1", complaint: { reference_number: "REF-2026-000001" } }],
          error: null,
        }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "punong" })).get("/audit-logs");

    expect(res.status).toBe(200);
    expect(res.body[0].complaint.reference_number).toBe("REF-2026-000001");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("complaint"));
  });

  it("returns a retryable failure without disclosing database diagnostics", async () => {
    const range = vi.fn()
      .mockResolvedValueOnce({ data: null, error: { code: "42501", message: "internal database diagnostics" } })
      .mockResolvedValueOnce({ data: [], error: null });
    const query = { order: () => query, range };
    mockSelect.mockReturnValue(query);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const app = buildTestApp({ id: "a1", role: "admin" });
      const failure = await request(app).get("/audit-logs/admin?offset=0");
      expect(failure.status).toBe(500);
      expect(failure.body).toEqual({ error: "Could not load audit logs." });
      expect(log).toHaveBeenCalledWith("Admin audit log query failed", { code: "42501" });

      const retry = await request(app).get("/audit-logs/admin?offset=0");
      expect(retry.status).toBe(200);
      expect(retry.body).toEqual({ entries: [], nextOffset: null });
      expect(range).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  });
});

describe("Secretary audit scope", () => {
  const actorId = "00000000-0000-4000-8000-000000000001";
  const caseId = "00000000-0000-4000-8000-000000000002";
  const caseRow = {
    actor_id: actorId, actor: { full_name: "Ana Reyes" }, complaint_id: caseId,
    complaint: { reference_number: "CASE-123" }, module: "Cases", action: "Registered case",
    created_at: "2026-12-06T16:00:00.000Z", private_metadata: "secret canary",
  };
  const secretary = buildTestApp({ role: "secretary" });

  beforeEach(() => {
    const rows = [
      { ...caseRow, id: "reset", module: "User Accounts", action: "Reset user password" },
      { ...caseRow, id: "unsafe", action: "credential=secret canary" },
      { ...caseRow, id: "unlinked", complaint: null },
      ...Array.from({ length: 251 }, (_, index) => ({ ...caseRow, id: String(index) })),
      { ...caseRow, id: "previous-day", created_at: "2026-12-06T15:59:59.999Z",
        module: "Scheduling", action: "Added schedule" },
    ];
    const query = {
      in: () => query, eq: () => query, order: () => query,
      range: (start, end) => Promise.resolve({ data: rows.slice(start, end + 1), error: null }),
    };
    mockSelect.mockReset().mockReturnValue(query);
  });

  it("counts all authorized rows, including repeated actions, across database batches", async () => {
    const response = await request(secretary).get("/audit-logs/secretary?page=2");
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(252);
    expect(response.body.entries).toHaveLength(25);
    expect(response.body.entries[0]).toMatchObject({ id: "25", caseId, caseReference: "CASE-123" });
    expect(response.text).not.toMatch(/secret canary|Reset user password/);
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("complaints!inner"));
  });

  it.each(["Ana Reyes", "Registered case", "Cases", "CASE-123"])("searches %s with combined filters and Manila dates", async (search) => {
    const response = await request(secretary).get("/audit-logs/secretary").query({
      search, module: "Cases", actor: actorId, from: "2026-12-07", to: "2026-12-07",
    });
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(251);
    expect(response.body.actors).toEqual([{ id: actorId, name: "Ana Reyes" }]);
  });

  it("applies the Manila end-of-day boundary", async () => {
    const response = await request(secretary).get("/audit-logs/secretary?to=2026-12-06");
    expect(response.body.entries.map(({ id }) => id)).toEqual(["previous-day"]);
  });

  it("restricts the legacy route and rejects audit writes", async () => {
    const response = await request(secretary).get("/audit-logs");
    expect(response.body).toHaveLength(252);
    expect(response.text).not.toMatch(/secret canary|Reset user password/);
    for (const method of ["post", "patch", "delete"]) {
      expect((await request(secretary)[method]("/audit-logs/secretary")).status).toBe(404);
    }
  });

  it.each(["admin", "punong", "lupon", "complainant"])("denies %s on the Secretary endpoint", async (role) => {
    expect((await request(buildTestApp({ role })).get("/audit-logs/secretary")).status).toBe(403);
  });

  it.each(["from=2026-02-30", "from=2026-12-07&to=2026-12-06", "page=0", "actor=bad", "module=Settings"])
  ("rejects invalid filters %s", async (query) => {
    expect((await request(secretary).get("/audit-logs/secretary?" + query)).status).toBe(400);
  });
});

describe("Punong audit activity", () => {
  const app = buildTestApp({ role: "punong" });
  const base = {
    actor_id: "actor-private", actor: { full_name: "Ana Reyes", email: "hidden@example.test" },
    complaint_id: "case-1", complaint: { reference_number: "REF-2026-123", details: "private case notes" },
    module: "Cases", action: "Registered case", created_at: "2026-12-06T16:00:00.000Z",
    raw_metadata: "private metadata canary",
  };

  beforeEach(() => {
    const rows = [
      { ...base, id: "sms", module: "Settings", action: "Sent test SMS to +639175551234" },
      { ...base, id: "unknown", module: "Credentials token=secret-module", action: "password=secret-action" },
      ...Array.from({ length: 250 }, (_, index) => ({ ...base, id: String(index) })),
      { ...base, id: "previous-day", created_at: "2026-12-06T15:59:59.999Z" },
    ];
    const query = {
      order: vi.fn(() => query),
      range: vi.fn((start, end) => Promise.resolve({ data: rows.slice(start, end + 1), error: null })),
    };
    mockSelect.mockReset().mockReturnValue(query);
  });

  it.each(["Ana Reyes", "Registered case", "Cases", "REF-2026-123"])(
    "applies combined Manila date and module filters and searches %s",
    async (search) => {
      const result = await request(app).get("/audit-logs/punong").query({
        search, module: "Cases", from: "2026-12-07", to: "2026-12-07", page: "2",
      });
      expect(result.status).toBe(200);
      expect(result.headers["cache-control"]).toBe("no-store");
      expect(result.body).toMatchObject({ total: 250, pageSize: 10, modules: ["Cases", "Other", "Settings"] });
      expect(result.body.entries).toHaveLength(10);
      expect(result.body.entries[0]).toMatchObject({ id: "10", caseReference: "REF-2026-123" });
      expect(result.text).not.toMatch(/actor-private|private metadata|hidden@example|private case notes/);
      const query = mockSelect.mock.results[0].value;
      expect(query.order.mock.calls.slice(0, 2)).toEqual([
        ["created_at", { ascending: false }], ["id", { ascending: false }],
      ]);
      expect(query.range.mock.calls).toEqual([[0, 249], [250, 499]]);
    },
  );

  it("retains historical rows while masking SMS destinations and unknown activity text", async () => {
    const result = await request(app).get("/audit-logs/punong");
    expect(result.body.total).toBe(253);
    expect(result.body.entries.slice(0, 2)).toMatchObject([
      { id: "sms", module: "Settings", activity: "Sent test SMS" },
      { id: "unknown", module: "Other", activity: "Activity details unavailable" },
    ]);
    expect(result.text).not.toMatch(/639175551234|secret-action|secret-module/);

    const bySecret = await request(app).get("/audit-logs/punong").query({ search: "secret-action" });
    expect(bySecret.body.total).toBe(0);

    mockSelect.mockReturnValueOnce({ order: () => Promise.resolve({ data: [
      { ...base, action: "Bearer secret-action" },
    ], error: null }) });
    const legacy = await request(app).get("/audit-logs");
    expect(legacy.body[0].action).toBe("Activity details unavailable");
    expect(legacy.text).not.toMatch(/secret-action|hidden@example|private metadata/);
  });

  it.each(["admin", "secretary", "lupon", "complainant", "respondent"])("rejects %s", async (role) => {
    const denied = await request(buildTestApp({ role })).get("/audit-logs/punong");
    expect(denied.status).toBe(403);
    expect(mockSelect).not.toHaveBeenCalled();
  });

  it("rejects writes and invalid filter values", async () => {
    for (const method of ["post", "patch", "delete"]) {
      expect((await request(app)[method]("/audit-logs/punong")).status).toBe(404);
    }
    for (const query of ["page=0", "module=invalid", "from=2026-02-30", "from=2026-12-07&to=2026-12-06"]) {
      expect((await request(app).get("/audit-logs/punong?" + query)).status).toBe(400);
    }
    expect(mockSelect).not.toHaveBeenCalled();
  });
});
