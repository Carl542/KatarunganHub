import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";

const { from, profile } = vi.hoisted(() => ({
  from: vi.fn(),
  profile: vi.fn(),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: "admin-id" } } }) },
    from,
  }),
}));

describe("System Administrator case API boundaries", () => {
  beforeEach(() => {
    from.mockReset();
    profile.mockReset();
    profile.mockResolvedValue({ data: { role: "admin", status: "Active" } });
    from.mockImplementation((table) => {
      if (table !== "profiles") throw new Error("An operational table was accessed");
      return { select: () => ({ eq: () => ({ single: profile }) }) };
    });
  });

  it.each([
    ["get", "/complaints"],
    ["post", "/complaints"],
    ["get", "/complaints/case-id"],
    ["patch", "/complaints/case-id/jurisdiction"],
    ["patch", "/complaints/case-id/workflow"],
    ["get", "/schedules"],
    ["post", "/complaints/case-id/schedules"],
    ["get", "/complaints/case-id/schedules"],
    ["post", "/complaints/case-id/pangkat"],
    ["get", "/complaints/case-id/pangkat"],
    ["post", "/complaints/case-id/attendance"],
    ["get", "/complaints/case-id/attendance"],
    ["get", "/complaints/case-id/attendance/record-id/attachment"],
    ["post", "/complaints/case-id/documents"],
    ["get", "/complaints/case-id/documents"],
    ["get", "/complaints/case-id/documents/doc-id/download"],
    ["patch", "/complaints/case-id/documents/doc-id"],
  ])("denies %s %s before reading or writing case data", async (method, path) => {
    const res = await request(createApp())[method](path).set("Authorization", "Bearer valid");
    expect(res.status).toBe(403);
    expect(from.mock.calls).toEqual([["profiles"]]);
  });

  it("enforces status and role changes on the next request with the same token", async () => {
    from.mockImplementation((table) => table === "profiles"
      ? { select: () => ({ eq: () => ({ single: profile }) }) }
      : { select: async () => ({ data: [] }) });
    const app = createApp();
    const settings = () => request(app).get("/settings").set("Authorization", "Bearer valid");

    expect((await settings()).status).toBe(200);
    profile.mockResolvedValue({ data: { role: "admin", status: "Inactive" } });
    expect((await settings()).status).toBe(403);
    profile.mockResolvedValue({ data: { role: "secretary", status: "Active" } });
    expect((await settings()).status).toBe(403);
  });

  it("mounts the eligible officials GET route and requires authentication and management access", async () => {
    const app = createApp();
    const path = "/lupon-profiles/eligible-officials";
    expect((await request(app).get(path)).status).toBe(401);
    profile.mockResolvedValue({ data: { role: "secretary", status: "Active" } });
    expect((await request(app).get(path).set("Authorization", "Bearer valid")).status).toBe(403);
    expect(from.mock.calls).toEqual([["profiles"]]);
  });
});
