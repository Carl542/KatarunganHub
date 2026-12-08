import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelectCount = vi.fn();
const mockInsert = vi.fn();
const mockParties = vi.fn();
const residentId = "00000000-0000-4000-8000-000000000003";
const mockUpdate = vi.fn();
const mockLogInsert = vi.fn();
const mockSchedulesSelect = vi.fn();
const mockNotificationsSelect = vi.fn();

function chainable(finalData) {
  const chain = {
    eq: () => chain,
    gte: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => chain,
    then: (resolve) => resolve({ data: finalData, error: null }),
  };
  return chain;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "complaints") {
        return {
          select: mockSelectCount,
          insert: mockInsert,
          update: mockUpdate,
        };
      }
      if (table === "profiles") return { select: mockParties };
      if (table === "case_status_logs") {
        return { insert: mockLogInsert };
      }
      if (table === "mediation_schedules") {
        return { select: mockSchedulesSelect };
      }
      if (table === "notifications") {
        return { select: mockNotificationsSelect };
      }
      return {};
    },
  }),
}));

// requireAuth normally verifies a real Supabase Bearer token. In these route
// tests, auth is out of scope (covered by auth.test.js) — trust req.user as
// injected by buildTestApp below, and keep the real requireRole (pure, no I/O).
vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    requireAuth: (req, res, next) => next(),
  };
});

const { default: complaintsRouter } = await import("./complaints.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/complaints", complaintsRouter);
  return app;
}

describe("Punong Barangay dashboard", () => {
  it.each(["admin", "secretary", "lupon", "complainant", "respondent"])("denies the %s role before querying cases", async (role) => {
    mockSelectCount.mockClear();
    const response = await request(buildTestApp({ role })).get("/complaints/punong-dashboard?hearings=true");
    expect(response.status).toBe(403);
    expect(mockSelectCount).not.toHaveBeenCalled();
  });

  it("returns all pages with attendance evidence and minimal fields", async () => {
    const firstPage = Array.from({ length: 500 }, (_, id) => ({ id: String(id) }));
    const finalCase = { id: "last", hearings: [{ id: "hearing", attendance: [{ complaint_id: "last" }] }] };
    const range = vi.fn().mockResolvedValueOnce({ data: firstPage }).mockResolvedValueOnce({ data: [finalCase] });
    const query = { order: vi.fn(() => query), range };
    mockSelectCount.mockClear();
    mockSelectCount.mockReturnValue(query);
    const response = await request(buildTestApp({ role: "punong" })).get("/complaints/punong-dashboard?hearings=true");

    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toEqual([...firstPage, finalCase]);
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(mockSelectCount).toHaveBeenCalledWith(expect.stringContaining("attendance:attendance_records("));
    expect(mockSelectCount).not.toHaveBeenCalledWith(expect.stringMatching(/narrative|phone_number|conflict_notes/));
  });

  it("lists only Punong cases with available hearing types", async () => {
    const records = [
      { id: "summons", type: "Lupon", status: "New", workflow_stage: "Summons issued", formations: [] },
      { id: "review", type: "Lupon", status: "New", workflow_stage: "Jurisdiction review", formations: [] },
      { id: "formation", type: "Lupon", status: "Active", workflow_stage: "Pangkat formation", formations: [] },
      { id: "formed", type: "Lupon", status: "Active", workflow_stage: "Pangkat formation", formations: [{ id: "panel" }] },
      { id: "closed", type: "Lupon", status: "Closed", workflow_stage: "Summons issued", formations: [] },
    ];
    const query = { order: () => query, range: async () => ({ data: records }) };
    mockSelectCount.mockReturnValue(query);
    const res = await request(buildTestApp({ role: "punong" })).get("/complaints/punong-dashboard?scheduleOptions=true");
    expect(res.status).toBe(200);
    expect(res.body.map(({ id }) => id)).toEqual(["summons", "formed"]);
    expect(res.body.every((record) => !Object.hasOwn(record, "formations"))).toBe(true);
  });
});

describe("POST /complaints/track", () => {
  beforeEach(() => {
    mockSelectCount.mockReset();
    mockSchedulesSelect.mockReset();
    mockNotificationsSelect.mockReset();
    mockSchedulesSelect.mockReturnValue(chainable([]));
    mockNotificationsSelect.mockReturnValue(chainable([]));
  });

  it("returns 400 when referenceNumber or verify is missing", async () => {
    const res = await request(buildTestApp(null)).post("/complaints/track").send({ referenceNumber: "REF-1" });
    expect(res.status).toBe(400);
  });

  it("returns 404 when the reference number does not exist", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: null, error: { message: "not found" } }) }),
    });

    const res = await request(buildTestApp(null))
      .post("/complaints/track")
      .send({ referenceNumber: "REF-does-not-exist", verify: "Cruz" });

    expect(res.status).toBe(404);
  });

  it("returns 404 when verify does not match either party", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: {
              id: "case-1",
              reference_number: "REF-2026-000042",
              complainant: { full_name: "Juan Dela Cruz", phone_number: "09171234567" },
              respondent: { full_name: "Pedro Reyes", phone_number: "09179876543" },
            },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp(null))
      .post("/complaints/track")
      .send({ referenceNumber: "REF-2026-000042", verify: "Santos" });

    expect(res.status).toBe(404);
  });

  it("returns full case details when verify matches the complainant's name", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: {
              id: "case-1",
              reference_number: "REF-2026-000042",
              status: "Under Mediation",
              workflow_stage: "Punong Barangay mediation",
              type: "Lupon",
              title: "Noise Disturbance",
              filed_at: "2026-06-01T09:15:00Z",
              category: { name: "Family Dispute" },
              complainant: { full_name: "Juan Dela Cruz", phone_number: "09171234567" },
              respondent: { full_name: "Pedro Reyes", phone_number: "09179876543" },
              status_logs: [
                { next_stage: "Jurisdiction review", created_at: "2026-06-01T09:30:00Z" },
                { next_stage: "Punong Barangay mediation", created_at: "2026-06-01T10:00:00Z" },
              ],
            },
            error: null,
          }),
      }),
    });
    mockSchedulesSelect.mockReturnValue(
      chainable([{ type: "Punong Barangay mediation", scheduled_at: "2026-06-03T10:00:00Z", venue: "Barangay Hall" }])
    );
    mockNotificationsSelect.mockReturnValue(chainable([{ message: "Mediation has been scheduled." }]));

    const res = await request(buildTestApp(null))
      .post("/complaints/track")
      .send({ referenceNumber: "REF-2026-000042", verify: "Dela Cruz" });

    expect(res.status).toBe(200);
    expect(res.body.complainant_name).toBe("Juan Dela Cruz");
    expect(res.body.respondent_name).toBe("Pedro Reyes");
    expect(res.body.timeline).toHaveLength(3);
    expect(res.body.next_schedule.venue).toBe("Barangay Hall");
    expect(res.body.latest_update).toBe("Mediation has been scheduled.");
  });

  it("matches on phone number too", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: {
              id: "case-1",
              reference_number: "REF-2026-000042",
              status: "New",
              workflow_stage: null,
              type: "Lupon",
              title: "Noise Disturbance",
              filed_at: "2026-06-01T09:15:00Z",
              category: null,
              complainant: { full_name: "Juan Dela Cruz", phone_number: "09171234567" },
              respondent: { full_name: "Pedro Reyes", phone_number: "09179876543" },
              status_logs: [],
            },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp(null))
      .post("/complaints/track")
      .send({ referenceNumber: "REF-2026-000042", verify: "09179876543" });

    expect(res.status).toBe(200);
    expect(res.body.respondent_name).toBe("Pedro Reyes");
  });
});

describe("POST /complaints", () => {
  beforeEach(() => {
    mockSelectCount.mockReset();
    mockInsert.mockReset();
    mockParties.mockReturnValue(chainable([{ id: residentId, role: "complainant" }]));
  });

  it("rejects non-secretary roles", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" }))
      .post("/complaints")
      .send({ title: "Neighbor dispute", complainantId: residentId, narrative: "A complete fixture complaint narrative.", type: "Lupon" });
    expect(res.status).toBe(403);
  });

  it("creates a case and returns a reference number for secretary", async () => {
    mockSelectCount.mockResolvedValue({ count: 41, error: null });
    mockInsert.mockReturnValue({
      select: () => ({
        single: () =>
          Promise.resolve({
            data: { id: "case-1", reference_number: "REF-2026-000042", title: "Neighbor dispute" },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints")
      .send({ title: "Neighbor dispute", complainantId: residentId, narrative: "A complete fixture complaint narrative.", type: "Lupon" });

    expect(res.status).toBe(201);
    expect(res.body.reference_number).toBe("REF-2026-000042");
  });

  it("retries a unique reference collision without issuing duplicate side effects", async () => {
    mockSelectCount.mockResolvedValue({ count: 41, error: null });
    mockInsert.mockImplementationOnce(() => ({
      select: () => ({ single: async () => ({ error: { code: "23505" } }) }),
    })).mockImplementationOnce((row) => ({
      select: () => ({ single: async () => ({ data: { ...row, id: "case-2" }, error: null }) }),
    }));
    const response = await request(buildTestApp({ id: "sec-1", role: "secretary" })).post("/complaints")
      .send({ title: "Fixture collision", complainantId: residentId, type: "Non-Lupon", narrative: "A complete fixture complaint narrative." });
    expect(response.status).toBe(201);
    expect(response.body.reference_number).toMatch(/-000043$/);
    expect(response.body.workflow_stage).toBe("Received");
    expect(mockInsert).toHaveBeenCalledTimes(2);
  });

  it("sends null instead of empty string for an omitted respondentId", async () => {
    mockSelectCount.mockResolvedValue({ count: 41, error: null });
    mockInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "case-1" }, error: null }),
      }),
    });

    await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints")
      .send({ title: "Neighbor dispute", complainantId: residentId, narrative: "A complete fixture complaint narrative.", respondentId: "", type: "Lupon" });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ respondent_id: null })
    );
  });

  it("stores category_id and priority_id when provided", async () => {
    mockSelectCount.mockResolvedValue({ count: 41, error: null });
    mockInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "case-1" }, error: null }),
      }),
    });

    await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints")
      .send({ title: "Neighbor dispute", complainantId: residentId, narrative: "A complete fixture complaint narrative.", type: "Lupon", categoryId: 2, priorityId: 3 });

    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ category_id: 2, priority_id: 3 })
    );
  });
});

describe("GET /complaints/:id", () => {
  beforeEach(() => {
    mockSelectCount.mockReset();
  });

  it("returns 404 when the case does not exist", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: null, error: { message: "not found" } }) }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/does-not-exist"
    );
    expect(res.status).toBe(404);
  });

  it("allows staff roles to view any case", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: { id: "case-1", complainant_id: "other-1", respondent_id: "other-2" },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1"
    );
    expect(res.status).toBe(200);
  });

  it("forbids a non-party complainant from viewing another party's case", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({
        single: () =>
          Promise.resolve({
            data: { id: "case-1", complainant_id: "other-1", respondent_id: "other-2" },
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "u1", role: "complainant" })).get(
      "/complaints/case-1"
    );
    expect(res.status).toBe(403);
  });

  it("embeds the creator's name and status log history for the Workflow tab", async () => {
    let capturedSelect;
    mockSelectCount.mockImplementation((selectArg) => {
      capturedSelect = selectArg;
      return {
        eq: () => ({
          single: () =>
            Promise.resolve({
              data: {
                id: "case-1",
                complainant_id: "other-1",
                respondent_id: "other-2",
                creator: { full_name: "Ana Reyes" },
                status_logs: [{ next_stage: "Jurisdiction review", created_at: "2026-07-18", actor: { full_name: "Ana Reyes" } }],
              },
              error: null,
            }),
        }),
      };
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1"
    );

    expect(res.status).toBe(200);
    expect(res.body.creator.full_name).toBe("Ana Reyes");
    expect(res.body.status_logs[0].actor.full_name).toBe("Ana Reyes");
    expect(capturedSelect).toEqual(expect.stringContaining("creator:profiles!created_by"));
    expect(capturedSelect).toEqual(expect.stringContaining("status_logs:case_status_logs"));
  });

  it("embeds complainant and respondent names for printable documents", async () => {
    let capturedSelect;
    mockSelectCount.mockImplementation((selectArg) => {
      capturedSelect = selectArg;
      return {
        eq: () => ({
          single: () =>
            Promise.resolve({
              data: {
                id: "case-1",
                complainant_id: "other-1",
                respondent_id: "other-2",
                complainant: { full_name: "Maria Santos" },
                respondent: { full_name: "Pedro Cruz" },
              },
              error: null,
            }),
        }),
      };
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1"
    );

    expect(res.status).toBe(200);
    expect(res.body.complainant.full_name).toBe("Maria Santos");
    expect(res.body.respondent.full_name).toBe("Pedro Cruz");
    expect(capturedSelect).toEqual(expect.stringContaining("complainant:profiles!complainant_id"));
    expect(capturedSelect).toEqual(expect.stringContaining("respondent:profiles!respondent_id"));
  });
});

describe("PATCH /complaints/:id/workflow", () => {
  beforeEach(() => {
    mockSelectCount.mockReset();
    mockUpdate.mockReset();
    mockLogInsert.mockReset();
    mockSchedulesSelect.mockReset();
    mockLogInsert.mockResolvedValue({ data: null, error: null });
  });

  function mockCurrentStage(stage, type = "Lupon") {
    mockSelectCount.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: { workflow_stage: stage, type }, error: null }) }),
    });
  }

  it("returns 404 when the case does not exist", async () => {
    mockSelectCount.mockReturnValue({
      eq: () => ({ single: () => Promise.resolve({ data: null, error: { message: "not found" } }) }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .patch("/complaints/does-not-exist/workflow")
      .send({ outcome: "Proceed to mediation" });

    expect(res.status).toBe(404);
  });

  it("rejects a role that cannot act on the current stage", async () => {
    mockCurrentStage("Punong Barangay mediation");

    const res = await request(buildTestApp({ id: "l1", role: "lupon" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Settlement reached" });

    expect(res.status).toBe(403);
  });

  it("rejects an outcome that isn't valid for the current stage", async () => {
    mockCurrentStage("Summons issued");

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Not a real outcome" });

    expect(res.status).toBe(400);
  });

  it("rejects mediation progression when no applicable schedule exists", async () => {
    mockCurrentStage("Summons issued");
    mockSchedulesSelect.mockReturnValue(chainable([]));
    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Proceed to mediation", expectedStage: "Summons issued" });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/mediation schedule/);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("advances the stage, updates status, and logs the transition on success", async () => {
    mockCurrentStage("Summons issued");
    mockSchedulesSelect.mockReturnValue(chainable([{ id: "mediation-1" }]));
    const update = {
      eq: () => update,
      neq: () => update,
      select: () => update,
      maybeSingle: async () => ({
        data: { id: "case-1", workflow_stage: "Punong Barangay mediation", status: "Under Mediation" },
        error: null,
      }),
    };
    mockUpdate.mockReturnValue(update);

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Proceed to mediation", notes: "Both parties notified" });

    expect(res.status).toBe(200);
    expect(res.body.workflow_stage).toBe("Punong Barangay mediation");
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ workflow_stage: "Punong Barangay mediation", status: "Under Mediation" })
    );
    expect(mockLogInsert).toHaveBeenCalledWith(
      expect.objectContaining({
        complaint_id: "case-1",
        previous_stage: "Summons issued",
        outcome: "Proceed to mediation",
        next_stage: "Punong Barangay mediation",
      })
    );
  });

  it("uses Non-Lupon rules for a Non-Lupon case: secretary can act, punong cannot", async () => {
    mockCurrentStage("Received", "Non-Lupon");

    const punongRes = await request(buildTestApp({ id: "p1", role: "punong" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Assigned to office/department" });
    expect(punongRes.status).toBe(403);

    const update = {
      eq: () => update,
      neq: () => update,
      select: () => update,
      maybeSingle: async () => ({
        data: { id: "case-1", workflow_stage: "Assigned", status: "Active" },
        error: null,
      }),
    };
    mockUpdate.mockReturnValue(update);

    const secretaryRes = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .patch("/complaints/case-1/workflow")
      .send({ outcome: "Assigned to office/department" });

    expect(secretaryRes.status).toBe(200);
    expect(secretaryRes.body.workflow_stage).toBe("Assigned");
  });

  it("resolves legacy court referral to Referred and rejects stale transitions", async () => {
    mockCurrentStage("Referred To Court", "Non-Lupon");
    const secretary = buildTestApp({ id: "sec-1", role: "secretary" });
    const stale = await request(secretary).patch("/complaints/case-1/workflow")
      .send({ outcome: "Acknowledged, action taken", expectedStage: "Assigned" });
    expect(stale.status).toBe(409);
    expect(mockUpdate).not.toHaveBeenCalled();

    const chain = {
      eq: vi.fn(() => chain),
      neq: () => chain,
      select: () => chain,
      maybeSingle: async () => ({
        data: { id: "case-1", workflow_stage: "Action in Progress", status: "Active" },
        error: null,
      }),
    };
    mockUpdate.mockReturnValue(chain);
    const result = await request(secretary).patch("/complaints/case-1/workflow")
      .send({ outcome: "Acknowledged, action taken", expectedStage: "Referred" });
    expect(result.status).toBe(200);
    expect(result.body.workflow_stage).toBe("Action in Progress");
    expect(chain.eq).toHaveBeenCalledWith("workflow_stage", "Referred To Court");
    expect(mockLogInsert).toHaveBeenCalledWith(expect.objectContaining({ previous_stage: "Referred", next_stage: "Action in Progress" }));
  });

});
