import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockCaseSingle = vi.fn();
const mockFormation = vi.fn();
const mockFacilitator = vi.fn();

vi.mock("../lib/notify.js", () => ({ notify: vi.fn() }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "mediation_schedules") {
        return { select: mockSelect, insert: mockInsert };
      }
      if (table === "complaints") {
        return { select: () => ({ eq: () => ({ single: mockCaseSingle }) }) };
      }
      if (table === "pangkat_formations") {
        const query = { eq: () => query, order: () => query, limit: () => query, maybeSingle: mockFormation };
        return { select: () => query };
      }
      if (table === "case_assignments") {
        const query = { eq: () => query, limit: () => query, maybeSingle: async () => ({ data: null }) };
        return { select: () => query };
      }
      if (table === "profiles") {
        return { select: () => ({ eq: () => ({ maybeSingle: mockFacilitator }) }) };
      }
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: schedulesRouter } = await import("./schedules.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/complaints/:complaintId/schedules", schedulesRouter);
  return app;
}

describe("schedules sub-resource", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockInsert.mockReset();
    mockCaseSingle.mockReset();
    mockFormation.mockReset();
    mockFacilitator.mockReset();
    mockCaseSingle.mockResolvedValue({
      data: { id: "case-1", complainant_id: "u1", respondent_id: "u2" },
      error: null,
    });
  });

  it("allows only the current chairperson to schedule an eligible hearing with a current facilitator", async () => {
    const chairperson = "00000000-0000-4000-8000-000000000001";
    const secretary = "00000000-0000-4000-8000-000000000002";
    const member = "00000000-0000-4000-8000-000000000003";
    mockFormation.mockResolvedValue({ data: { chairperson_id: chairperson, secretary_id: secretary, member_id: member } });
    mockFacilitator.mockResolvedValue({ data: { status: "Active", role: "lupon" } });
    const complaint = { id: "case-1", type: "Lupon", status: "Active", workflow_stage: "Pangkat conciliation" };
    mockCaseSingle.mockResolvedValue({ data: complaint });
    mockSelect.mockReturnValue({ eq: () => ({ eq: async () => ({ data: [] }) }) });
    mockInsert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "sched-1" } }) }) });
    const schedule = { type: "Pangkat conciliation", scheduledAt: "2099-01-01T09:00:00+08:00", venue: "Hearing Room", facilitatorId: member };
    const create = (id, payload = schedule) => request(buildTestApp({ id, role: "lupon" }))
      .post("/complaints/case-1/schedules").send(payload);

    for (const id of [secretary, member, "former-chairperson"]) expect((await create(id)).status).toBe(403);
    expect((await create(chairperson, { ...schedule, facilitatorId: "00000000-0000-4000-8000-000000000004" })).status).toBe(400);
    expect((await create(chairperson, { ...schedule, type: "Follow-up conference" })).status).toBe(403);
    expect(mockInsert).not.toHaveBeenCalled();
    expect((await create(chairperson)).status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({ facilitator_id: member, scheduled_at: "2099-01-01T01:00:00.000Z" }));
    mockCaseSingle.mockResolvedValue({ data: { ...complaint, status: "Closed" } });
    expect((await create(chairperson)).status).toBe(403);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("rejects non-staff roles from creating a schedule", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" }))
      .post("/complaints/case-1/schedules")
      .send({ type: "Summons", scheduledAt: "2026-08-01T09:00:00Z", venue: "Barangay Hall" });
    expect(res.status).toBe(403);
  });

  it("creates a schedule for staff", async () => {
    mockInsert.mockReturnValue({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: { id: "sched-1", type: "Summons", scheduled_at: "2026-08-01T09:00:00Z" },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/schedules")
      .send({ type: "Summons", scheduledAt: "2026-08-01T09:00:00Z", venue: "Barangay Hall" });

    expect(res.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ complaint_id: "case-1", type: "Summons" })
    );
  });

  it("lists schedules for a case", async () => {
    mockSelect.mockReturnValue({
      eq: () => ({
        order: () => Promise.resolve({ data: [{ id: "sched-1" }], error: null }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1/schedules"
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it("joins the facilitator's name into the listing", async () => {
    mockSelect.mockReturnValue({
      eq: () => ({
        order: () =>
          Promise.resolve({
            data: [{ id: "sched-1", facilitator: { full_name: "Hon. Roberto Lim" } }],
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1/schedules"
    );

    expect(res.status).toBe(200);
    expect(res.body[0].facilitator.full_name).toBe("Hon. Roberto Lim");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("facilitator:profiles"));
  });
});
