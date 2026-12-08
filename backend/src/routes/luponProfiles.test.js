import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
const mockAccounts = vi.fn();
const mockAudit = vi.fn();
const officialId = "00000000-0000-4000-8000-000000000012";

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "lupon_profiles") {
        return { select: mockSelect, insert: mockInsert, update: mockUpdate, delete: mockDelete };
      }
      if (table === "profiles") return { select: mockAccounts };
      if (table === "audit_logs") return { insert: mockAudit };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: luponProfilesRouter } = await import("./luponProfiles.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/lupon-profiles", luponProfilesRouter);
  return app;
}

describe("lupon profiles routes", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockInsert.mockReset();
    mockUpdate.mockReset();
    mockDelete.mockReset();
    mockAccounts.mockReset();
    mockAudit.mockReset();
    mockAccounts.mockReturnValue({ eq: () => ({
      maybeSingle: async () => ({ data: { role: "lupon", status: "Active" } }),
    }) });
  });

  it("allows any staff role to list profiles", async () => {
    mockSelect.mockReturnValue({ order: () => Promise.resolve({ data: [{ id: "lp1" }], error: null }) });
    const res = await request(buildTestApp({ id: "l1", role: "lupon" })).get("/lupon-profiles");
    expect(res.status).toBe(200);
  });

  it("joins the linked profile's name into the listing", async () => {
    mockSelect.mockReturnValue({
      order: () =>
        Promise.resolve({
          data: [{ id: "lp1", position: "Lupon Member", profile: { full_name: "Elena Cruz" } }],
          error: null,
        }),
    });

    const res = await request(buildTestApp({ id: "l1", role: "lupon" })).get("/lupon-profiles");

    expect(res.status).toBe(200);
    expect(res.body[0].profile.full_name).toBe("Elena Cruz");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("profiles"));
  });

  it("returns all Punong membership pages with server-derived status", async () => {
    const first = Array.from({ length: 500 }, (_, id) => ({ id, profile: null }));
    const last = { id: 500, profile: { role: "lupon", status: "Inactive" } };
    const range = vi.fn().mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: [last] });
    const query = { order: vi.fn(() => query), range };
    mockSelect.mockReturnValue(query);
    const res = await request(buildTestApp({ id: "p1", role: "punong" })).get("/lupon-profiles");
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toHaveLength(501);
    expect(res.body[0].membershipStatus).toBe("Unlinked");
    expect(res.body.at(-1).membershipStatus).toBe("Inactive");
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
  });

  it("rejects non admin/punong from creating a profile", async () => {
    const res = await request(buildTestApp({ id: "s1", role: "secretary" }))
      .post("/lupon-profiles")
      .send({ profileId: "p1", position: "Member" });
    expect(res.status).toBe(403);
  });

  it("allows admin to create a profile", async () => {
    mockInsert.mockReturnValue({
      select: () => ({ single: () => Promise.resolve({ data: { id: "lp1" }, error: null }) }),
    });
    const res = await request(buildTestApp({ id: "a1", role: "admin" }))
      .post("/lupon-profiles")
      .send({ profileId: officialId, term: "2025–2027", contact: "+63 917 123 4567", availability: " Evening " });
    expect(res.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith({
      profile_id: officialId, position: "Lupon Member", term: "2025-2027", contact: "+63 917 123 4567", availability: "Evening",
    });
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "Added Lupon profile", actor_id: "a1" }));
  });

  it("queries active eligible officials without a registered membership", async () => {
    const withoutMembership = vi.fn(() => ({ order: async () => ({ data: [{ id: officialId, role: "lupon" }] }) }));
    const roles = vi.fn(() => ({ is: withoutMembership }));
    const status = vi.fn(() => ({ in: roles }));
    mockAccounts.mockReturnValue({ eq: status });
    const res = await request(buildTestApp({ id: "p1", role: "punong" })).get("/lupon-profiles/eligible-officials");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ id: officialId, role: "lupon" }]);
    expect(mockAccounts).toHaveBeenCalledWith("id, full_name, role, lupon_profiles()");
    expect(status).toHaveBeenCalledWith("status", "Active");
    expect(roles).toHaveBeenCalledWith("role", ["punong", "secretary", "lupon"]);
    expect(withoutMembership).toHaveBeenCalledWith("lupon_profiles", null);
  });

  it("lets a secretary read the directory but blocks eligibility lookup", async () => {
    mockSelect.mockReturnValue({ order: async () => ({ data: [] }) });
    const app = buildTestApp({ id: "s1", role: "secretary" });
    expect((await request(app).get("/lupon-profiles")).status).toBe(200);
    expect((await request(app).get("/lupon-profiles/eligible-officials")).status).toBe(403);
    expect(mockAccounts).not.toHaveBeenCalled();
  });

  it.each([
    { role: "admin", status: "Active" },
    { role: "complainant", status: "Active" },
    { role: "lupon", status: "Inactive" },
    null,
  ])("rejects ineligible account data %j before insert", async (data) => {
    mockAccounts.mockReturnValue({ eq: () => ({ maybeSingle: async () => ({ data }) }) });
    const res = await request(buildTestApp({ id: "a1", role: "admin" }))
      .post("/lupon-profiles").send({ profileId: officialId });
    expect(res.status).toBe(422);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it.each([
    { position: "Pangkat Chairperson" }, { term: "2027-2025" }, { contact: "abc" },
    { availability: ["weekday"] }, { skill: "x".repeat(161) }, { conflictNotes: "x".repeat(1001) },
  ])("rejects invalid registration details before lookup", async (invalid) => {
    const res = await request(buildTestApp({ id: "a1", role: "admin" }))
      .post("/lupon-profiles").send({ profileId: officialId, ...invalid });
    expect(res.status).toBe(400);
    expect(mockAccounts).not.toHaveBeenCalled();
  });

  it("returns a conflict for a duplicate official", async () => {
    mockInsert.mockReturnValue({ select: () => ({ single: async () => ({ error: { code: "23505" } }) }) });
    const res = await request(buildTestApp({ id: "a1", role: "admin" }))
      .post("/lupon-profiles").send({ profileId: officialId });
    expect(res.status).toBe(409);
    expect(mockAudit).not.toHaveBeenCalled();
  });

  it("joins the linked profile's account status too", async () => {
    mockSelect.mockReturnValue({
      order: () =>
        Promise.resolve({
          data: [{ id: "lp1", profile: { full_name: "Elena Cruz", status: "Active" } }],
          error: null,
        }),
    });

    const res = await request(buildTestApp({ id: "l1", role: "lupon" })).get("/lupon-profiles");

    expect(res.body[0].profile.status).toBe("Active");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("status"));
  });

  it("reports membership status from the account and recognized term dates", async () => {
    const active = { role: "lupon", status: "Active" };
    mockSelect.mockReturnValue({ order: async () => ({ data: [
      { profile: active }, { profile: { ...active, status: "Inactive" } }, { profile: null },
      { profile: { ...active, status: null } },
      { profile: { ...active, role: "respondent" } },
      { profile: active, term: "1990-1993" }, { profile: active, term: "2090-2093" }, { profile: active, term: "Legacy term" },
    ] }) });
    const res = await request(buildTestApp({ id: "a1", role: "admin" })).get("/lupon-profiles");
    expect(res.body.map((row) => row.membershipStatus)).toEqual([
      "Active", "Inactive", "Unlinked", "Account status unavailable", "Ineligible",
      "Term ended", "Term upcoming", "Term unverified",
    ]);
  });

  it("sends the Secretary the conflict indicator and keeps detailed notes for membership managers", async () => {
    mockSelect.mockReturnValue({ order: async () => ({ data: [{
      id: "lp1", profile_id: officialId, profile: { full_name: "Elena Cruz", role: "lupon", status: "Active" },
      position: "Pangkat Chairperson", conflict_notes: "Local restricted note",
    }] }) });
    const secretary = await request(buildTestApp({ id: "s1", role: "secretary" })).get("/lupon-profiles");
    expect(secretary.body[0]).toMatchObject({
      id: "lp1", profile: { full_name: "Elena Cruz" }, position: "Pangkat Chairperson",
      membershipStatus: "Active", hasConflictInfo: true,
    });
    expect(secretary.body[0]).not.toHaveProperty("conflict_notes");
    expect(secretary.body[0]).not.toHaveProperty("profile_id");
    const admin = await request(buildTestApp({ id: "a1", role: "admin" })).get("/lupon-profiles");
    expect(admin.body[0]).toMatchObject({ conflict_notes: "Local restricted note", membershipStatus: "Active" });
  });

  it("rejects non admin/punong from updating a profile", async () => {
    const res = await request(buildTestApp({ id: "s1", role: "secretary" }))
      .patch("/lupon-profiles/lp1")
      .send({ position: "Pangkat Secretary" });
    expect(res.status).toBe(403);
  });

  it("allows punong to update a profile", async () => {
    mockUpdate.mockReturnValue({
      eq: () => ({
        select: () => ({
          maybeSingle: () => Promise.resolve({ data: { id: "lp1", position: "Pangkat Secretary", skill: "Family mediation" }, error: null }),
        }),
      }),
    });

    const res = await request(buildTestApp({ id: "p1", role: "punong" }))
      .patch("/lupon-profiles/lp1")
      .send({ skill: "Family mediation" });

    expect(res.status).toBe(200);
    expect(res.body.position).toBe("Pangkat Secretary");
    expect(mockUpdate).toHaveBeenCalledWith({ skill: "Family mediation" });
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "Updated Lupon profile" }));
  });

  it.each([{ profileId: officialId }, { position: "Pangkat Secretary" }])("blocks changes to a profile's official or position", async (data) => {
    const res = await request(buildTestApp({ id: "a1", role: "admin" })).patch("/lupon-profiles/lp1").send(data);
    expect(res.status).toBe(400);
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("rejects non admin/punong from removing a profile", async () => {
    const res = await request(buildTestApp({ id: "s1", role: "secretary" })).delete("/lupon-profiles/lp1");
    expect(res.status).toBe(403);
  });

  it("allows admin to remove a profile", async () => {
    mockDelete.mockReturnValue({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: { id: "lp1" } }) }) }) });

    const res = await request(buildTestApp({ id: "a1", role: "admin" })).delete("/lupon-profiles/lp1");

    expect(res.status).toBe(204);
    expect(mockDelete).toHaveBeenCalled();
    expect(mockAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "Removed Lupon profile" }));
  });

  it("returns 404 without an audit entry when removal finds no profile", async () => {
    mockDelete.mockReturnValue({ eq: () => ({ select: () => ({ maybeSingle: async () => ({ data: null }) }) }) });
    const res = await request(buildTestApp({ id: "p1", role: "punong" })).delete("/lupon-profiles/lp1");
    expect(res.status).toBe(404);
    expect(mockAudit).not.toHaveBeenCalled();
  });
});
