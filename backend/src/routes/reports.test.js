import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockPangkatSelect = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "complaints") return { select: mockSelect };
      if (table === "pangkat_formations") return { select: mockPangkatSelect };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: reportsRouter } = await import("./reports.js");

function buildTestApp(user) {
  const app = express();
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/reports", reportsRouter);
  return app;
}

function chainable(finalData) {
  // A query-builder stand-in where every filter method returns itself, and
  // the object is awaitable (thenable) to resolve with { data, error }.
  const chain = {
    gte: () => chain,
    lt: () => chain,
    lte: () => chain,
    eq: () => chain,
    in: () => chain,
    order: () => chain,
    range: () => chain,
    ilike: () => chain,
    or: () => chain,
    then: (resolve) => resolve({ data: finalData, error: null }),
  };
  return chain;
}

describe("GET /reports/summary", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockPangkatSelect.mockReset();
    mockPangkatSelect.mockReturnValue(chainable([]));
  });

  it("rejects citizen roles", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" })).get("/reports/summary");
    expect(res.status).toBe(403);
  });

  it("aggregates totals, status, and type breakdown", async () => {
    mockSelect.mockReturnValue(
      chainable([
        { status: "New", type: "Lupon" },
        { status: "Closed", type: "Lupon" },
        { status: "Closed", type: "Non-Lupon" },
      ])
    );

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/reports/summary");

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.closed).toBe(2);
    expect(res.body.byStatus).toEqual({ New: 1, Closed: 2 });
    expect(res.body.byType).toEqual({ Lupon: 2, "Non-Lupon": 1 });
  });

  it("aggregates category and priority breakdown, defaulting unset ones", async () => {
    mockSelect.mockReturnValue(
      chainable([
        { status: "New", type: "Lupon", category: { name: "Family Dispute" }, priority: { name: "High" } },
        { status: "New", type: "Lupon", category: { name: "Family Dispute" }, priority: null },
        { status: "Closed", type: "Lupon", category: null, priority: null },
      ])
    );

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/reports/summary");

    expect(res.body.byCategory).toEqual({ "Family Dispute": 2, Uncategorized: 1 });
    expect(res.body.byPriority).toEqual({ High: 1, Unset: 2 });
  });

  it("groups Secretary complainants by account and keeps namesakes separate", async () => {
    mockSelect.mockReturnValue(
      chainable([
        { id: "c1", complainant_id: "resident-1", status: "New", type: "Lupon", complainant: { full_name: "Maria Santos" } },
        { id: "c2", complainant_id: "resident-2", status: "New", type: "Lupon", complainant: { full_name: "Maria Santos" } },
        { id: "c3", status: "Closed", type: "Lupon", complainant: null },
      ])
    );

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/reports/summary");

    expect(res.body.byProponent).toEqual({ "Maria Santos": 1, "Maria Santos (2)": 1, "Complainant not recorded": 1 });
  });

  it("provides the Admin with aggregate results without complainant names", async () => {
    mockSelect.mockReturnValue(chainable([
      { id: "c1", status: "New", type: "Lupon", complainant: { full_name: "Maria Santos" } },
    ]));
    const res = await request(buildTestApp({ id: "a1", role: "admin" })).get("/reports/summary");
    expect(res.status).toBe(200);
    expect(res.body.byStatus).toEqual({ New: 1 });
    expect(res.body).not.toHaveProperty("byProponent");
    expect(mockSelect.mock.calls[0][0]).not.toContain("complainant");
  });

  it("uses inclusive Manila filing days, counts open workflow statuses, and groups filings by month", async () => {
    const chain = chainable([
      { id: "a", status: "Settlement monitoring", type: "Lupon", filed_at: "2026-01-31T15:59:00Z" },
      { id: "b", status: "Closed", type: "Non-Lupon", filed_at: "2026-01-31T16:00:00Z" },
      { id: "c", status: "Proper disposition", type: "Lupon", filed_at: "2026-02-28T15:59:00Z" },
    ]);
    const start = vi.spyOn(chain, "gte");
    const end = vi.spyOn(chain, "lt");
    const search = vi.spyOn(chain, "ilike");
    mockSelect.mockReturnValue(chain);
    const res = await request(buildTestApp({ role: "admin" }))
      .get("/reports/summary?dateFrom=2026-01-31&dateTo=2026-02-28&search=REF");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 3, active: 2, closed: 1, byMonth: { "2026-01": 1, "2026-02": 2 } });
    expect(start).toHaveBeenCalledWith("filed_at", "2026-01-30T16:00:00.000Z");
    expect(end).toHaveBeenCalledWith("filed_at", "2026-02-28T16:00:00.000Z");
    expect(search).toHaveBeenCalledWith("reference_number", "%REF%");
  });

  it.each(["admin", "punong"])("pages through %s filings beyond the first result batch", async (role) => {
    const rows = Array.from({ length: 501 }, (_, id) => ({
      id, status: "Closed", type: "Non-Lupon", filed_at: "2026-02-01T00:00:00Z",
    }));
    const range = vi.fn((from, to) => Promise.resolve({ data: rows.slice(from, to + 1), error: null }));
    mockSelect.mockReturnValue({ order: () => ({ range }) });
    const res = await request(buildTestApp({ role })).get("/reports/summary");
    expect(res.body).toMatchObject({ total: 501, closed: 501, byMonth: { "2026-02": 501 } });
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
  });

  it("counts distinct cases per eligible Pangkat official without merging namesakes", async () => {
    mockSelect.mockReturnValue(chainable([
      { id: "c1", status: "New", type: "Lupon" },
      { id: "c2", status: "Closed", type: "Lupon" },
      { id: "c3", status: "Closed", type: "Non-Lupon" },
    ]));
    const officer = { id: "l1", full_name: "Elena Cruz", role: "lupon" };
    const namesake = { id: "l2", full_name: "Elena Cruz", role: "secretary" };
    const ineligible = { id: "a1", full_name: "Administrator", role: "admin" };
    const formations = chainable([
      { complaint_id: "c1", chairperson: officer, secretary: namesake, member: ineligible },
      { complaint_id: "c1", chairperson: namesake, member: officer },
      { complaint_id: "c2", chairperson: officer },
    ]);
    const selectCases = vi.spyOn(formations, "in");
    mockPangkatSelect.mockReturnValue(formations);
    const res = await request(buildTestApp({ role: "admin" })).get("/reports/summary");
    expect(res.body.byLupon).toEqual({ "Elena Cruz": 2, "Elena Cruz (2)": 1 });
    expect(selectCases).toHaveBeenCalledWith("complaint_id", ["c1", "c2"]);
  });

  it("reports Punong filings by Manila month and counts historical Pangkat cases by member ID", async () => {
    const cases = chainable([
      { id: "one", type: "Lupon", status: "Closed", filed_at: "2026-01-31T15:59:00Z" },
      { id: "two", type: "Lupon", status: "New", filed_at: "2026-01-31T16:00:00Z" },
      { id: "three", type: "Pending classification", status: "Active", filed_at: "2026-02-28T15:59:00Z" },
    ]);
    const search = vi.spyOn(cases, "or");
    const end = vi.spyOn(cases, "lt");
    mockSelect.mockReturnValue(cases);
    const first = { id: "l1", full_name: "Same Name", role: "lupon" };
    const former = { id: "l2", full_name: "Same Name", role: "complainant" };
    const assignments = chainable([
      { complaint_id: "one", chairperson: first, secretary: former },
      { complaint_id: "one", secretary: first },
      { complaint_id: "two", member: first },
    ]);
    const matchCases = vi.spyOn(assignments, "in");
    mockPangkatSelect.mockReturnValue(assignments);

    const result = await request(buildTestApp({ role: "punong" }))
      .get("/reports/summary").query({ dateTo: "2026-02-28", search: "Case, 50%" });

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({
      total: 3, active: 2, closed: 1,
      byMonth: { "2026-01": 1, "2026-02": 2 },
      byLupon: { "Same Name": 2, "Same Name (2)": 1 },
    });
    expect(end).toHaveBeenCalledWith("filed_at", "2026-02-28T16:00:00.000Z");
    expect(search.mock.calls[0][0]).toContain(JSON.stringify("%Case, 50" + String.fromCharCode(92) + "%%"));
    expect(matchCases).toHaveBeenCalledWith("complaint_id", ["one", "two"]);
  });

  it("uses only recorded filing timestamps for Punong and leaves Secretary report fields intact", async () => {
    mockSelect.mockReturnValue(chainable([
      { id: "1", status: "New", type: "Non-Lupon", filed_at: "2026-12-31T15:59:59+00:00" },
      { id: "2", status: "Closed", type: "Non-Lupon", filed_at: "2026-12-31T16:00:00+00:00" },
      { id: "3", status: "New", type: "Non-Lupon", filed_at: null, created_at: "2026-12-31T16:00:00+00:00" },
      { id: "4", status: "New", type: "Non-Lupon", filed_at: "not a timestamp" },
    ]));

    const punong = await request(buildTestApp({ role: "punong" })).get("/reports/summary");
    expect(punong.status).toBe(200);
    expect(punong.body).toMatchObject({ total: 4, byMonth: { "2026-12": 1, "2027-01": 1 } });
    expect(mockSelect.mock.calls[0][0]).toContain("filed_at");

    const secretary = await request(buildTestApp({ role: "secretary" })).get("/reports/summary");
    expect(secretary.status).toBe(200);
    expect(secretary.body).not.toHaveProperty("byMonth");
    expect(secretary.body).toHaveProperty("byProponent");
  });

  it("rejects invalid and reversed report dates", async () => {
    const app = buildTestApp({ role: "admin" });
    for (const query of ["dateFrom=2026-02-30", "dateFrom=2026-03-02&dateTo=2026-03-01"]) {
      expect((await request(app).get(`/reports/summary?${query}`)).status).toBe(400);
    }
  });

  it("aggregates byLupon from Pangkat formations tied to the filtered cases", async () => {
    mockSelect.mockReturnValue(
      chainable([
        { id: "c1", status: "New", type: "Lupon" },
        { id: "c2", status: "Closed", type: "Lupon" },
      ])
    );
    mockPangkatSelect.mockReturnValue(
      chainable([
        {
          complaint_id: "c1",
          chairperson: { id: "official-1", full_name: "Elena Cruz" },
          secretary: { id: "official-2", full_name: "Ben Reyes" },
          member: { id: "official-3", full_name: "Ana Lopez" },
        },
        {
          complaint_id: "c2",
          chairperson: { id: "official-1", full_name: "Elena Cruz" },
          secretary: { id: "official-2", full_name: "Ben Reyes" },
          member: { id: "official-3", full_name: "Ana Lopez" },
        },
      ])
    );

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/reports/summary");

    expect(res.body.byLupon).toEqual({ "Elena Cruz": 2, "Ben Reyes": 2, "Ana Lopez": 2 });
  });

  it("skips the Pangkat formations query when there are no matching cases", async () => {
    mockSelect.mockReturnValue(chainable([]));

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/reports/summary");

    expect(res.body.byLupon).toEqual({});
    expect(mockPangkatSelect).not.toHaveBeenCalled();
  });

  it("applies dateFrom/dateTo/filedBy filters to the query", async () => {
    const chain = chainable([]);
    const gteSpy = vi.spyOn(chain, "gte");
    const ltSpy = vi.spyOn(chain, "lt");
    const eqSpy = vi.spyOn(chain, "eq");
    mockSelect.mockReturnValue(chain);

    await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/reports/summary?dateFrom=2026-01-01&dateTo=2026-12-31&filedBy=sec-1"
    );

    expect(gteSpy).toHaveBeenCalledWith("filed_at", "2025-12-31T16:00:00.000Z");
    expect(ltSpy).toHaveBeenCalledWith("filed_at", "2026-12-31T16:00:00.000Z");
    expect(eqSpy).toHaveBeenCalledWith("created_by", "sec-1");
  });
});
