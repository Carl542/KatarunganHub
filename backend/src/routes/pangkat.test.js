import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockCaseSingle = vi.fn();
const mockRoster = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "pangkat_formations") {
        return { select: mockSelect, insert: mockInsert };
      }
      if (table === "lupon_profiles") return { select: () => ({ in: mockRoster }) };
      if (table === "complaints") {
        return { select: () => ({ eq: () => ({ single: mockCaseSingle }) }) };
      }
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: pangkatRouter } = await import("./pangkat.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/complaints/:complaintId/pangkat", pangkatRouter);
  return app;
}

const validBody = {
  formationDate: "2025-08-01",
  chairpersonId: "00000000-0000-4000-8000-000000000001",
  secretaryId: "00000000-0000-4000-8000-000000000002",
  memberId: "00000000-0000-4000-8000-000000000003",
  conflictNotes: "None declared",
};

describe("pangkat sub-resource", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockInsert.mockReset();
    mockCaseSingle.mockReset();
    mockRoster.mockReset();
    mockCaseSingle.mockResolvedValue({
      data: { id: "case-1", complainant_id: "u1", respondent_id: "u2", type: "Lupon", status: "Under Mediation", workflow_stage: "Pangkat formation" },
      error: null,
    });
  });

  it("rejects roles other than punong/secretary", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "lupon" }))
      .post("/complaints/case-1/pangkat")
      .send(validBody);
    expect(res.status).toBe(403);
  });

  it("rejects when chairperson, secretary, and member aren't three distinct people", async () => {
    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/pangkat")
      .send({ ...validBody, secretaryId: validBody.chairpersonId });
    expect(res.status).toBe(400);
  });

  it("creates a formation record with three distinct people", async () => {
    const ids = [validBody.chairpersonId, validBody.secretaryId, validBody.memberId];
    mockRoster.mockResolvedValue({
      data: ids.map((profile_id) => ({ profile_id, term: null, profile: { role: "lupon", status: "Active" } })),
      error: null,
    });
    mockInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "pf-1", ...validBody }, error: null }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/pangkat")
      .send(validBody);

    expect(res.status).toBe(201);
    expect(mockRoster).toHaveBeenCalledWith("profile_id", ids);
    expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({
      complaint_id: "case-1", formation_date: validBody.formationDate, chairperson_id: validBody.chairpersonId,
    }));
  });

  it("lists formations for a case", async () => {
    mockSelect.mockReturnValue({
      eq: () => ({
        order: () => Promise.resolve({ data: [{ id: "pf-1" }], error: null }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1/pangkat"
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it("joins chairperson/secretary/member names into the listing", async () => {
    mockSelect.mockReturnValue({
      eq: () => ({
        order: () =>
          Promise.resolve({
            data: [
              {
                id: "pf-1",
                chairperson: { full_name: "Elena Cruz" },
                secretary: { full_name: "Ana Reyes" },
                member: { full_name: "Hon. Roberto Lim" },
              },
            ],
            error: null,
          }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1/pangkat"
    );

    expect(res.status).toBe(200);
    expect(res.body[0].chairperson.full_name).toBe("Elena Cruz");
    expect(res.body[0].secretary.full_name).toBe("Ana Reyes");
    expect(res.body[0].member.full_name).toBe("Hon. Roberto Lim");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("chairperson:profiles"));
  });
});
