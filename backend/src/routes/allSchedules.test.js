import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";

const mockSelect = vi.fn();
const mockUpdate = vi.fn();
const mockNotify = vi.fn();
vi.mock("../lib/notify.js", () => ({ notify: (...args) => mockNotify(...args) }));
vi.mock("../lib/settingsGateway.js", () => ({ configuredSmsProvider: () => "Textbee" }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: (table) => {
      if (table === "mediation_schedules") return { select: mockSelect, update: mockUpdate };
      return {};
    },
  }),
}));

vi.mock("../middleware/auth.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, requireAuth: (req, res, next) => next() };
});

const { default: allSchedulesRouter } = await import("./allSchedules.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/schedules", allSchedulesRouter);
  return app;
}

describe("GET /schedules", () => {
  beforeEach(() => {
    mockSelect.mockReset();
  });

  it("rejects citizen roles", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" })).get("/schedules");
    expect(res.status).toBe(403);
  });

  it("lists schedules across all cases with the complaint reference joined", async () => {
    mockSelect.mockReturnValue({
      order: () =>
        Promise.resolve({
          data: [
            {
              id: "sched-1",
              scheduled_at: "2026-08-01T09:00:00Z",
              complaint: { reference_number: "REF-2026-000001", title: "Noise dispute" },
            },
          ],
          error: null,
        }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get("/schedules");

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].complaint.reference_number).toBe("REF-2026-000001");
    expect(mockSelect).toHaveBeenCalledWith(expect.stringContaining("complaint"));
  });

  it("paginates the full Punong calendar without requesting party details", async () => {
    const firstPage = Array.from({ length: 500 }, (_, id) => ({ id }));
    const finalPage = [{ id: 500 }];
    const range = vi.fn().mockResolvedValueOnce({ data: firstPage }).mockResolvedValueOnce({ data: finalPage });
    const query = { order: vi.fn(() => query), range };
    mockSelect.mockReturnValue(query);
    const res = await request(buildTestApp({ id: "p1", role: "punong" })).get("/schedules");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([...firstPage, ...finalPage]);
    expect(range.mock.calls).toEqual([[0, 499], [500, 999]]);
    expect(mockSelect).not.toHaveBeenCalledWith(expect.stringMatching(/complainant|respondent/));
  });
});

describe("POST /schedules/send-reminders", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockUpdate.mockReset();
    mockNotify.mockReset();
    let claimed = false;
    const update = {
      eq: () => update, is: () => update, select: () => update,
      maybeSingle: async () => {
        if (claimed) return { data: null };
        claimed = true;
        return { data: { id: "sched-1" } };
      },
    };
    mockUpdate.mockReturnValue(update);
  });

  it("rejects non-admin roles", async () => {
    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).post("/schedules/send-reminders");
    expect(res.status).toBe(403);
  });

  it("requires confirmation before reading schedules or sending", async () => {
    const res = await request(buildTestApp({ id: "a1", role: "admin" })).post("/schedules/send-reminders");
    expect(res.status).toBe(400);
    expect(mockSelect).not.toHaveBeenCalled();
    expect(mockNotify).not.toHaveBeenCalled();
  });

  it("sends a reminder for schedules happening tomorrow and marks them sent", async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(10, 0, 0, 0);

    mockSelect.mockReturnValue({
      is: () => ({
        eq: () => ({
          gte: () => ({
            lt: () =>
              Promise.resolve({
                data: [
                  {
                    id: "sched-1",
                    type: "Punong Barangay mediation",
                    scheduled_at: tomorrow.toISOString(),
                    venue: "Barangay Hall",
                    complaint_id: "case-1",
                    complaint: { reference_number: "REF-2026-000001", complainant_id: "u1", respondent_id: "u2" },
                  },
                ],
                error: null,
              }),
          }),
        }),
      }),
    });

    const app = buildTestApp({ id: "a1", role: "admin" });
    const send = () => request(app).post("/schedules/send-reminders").send({ confirmed: true });
    const results = await Promise.all([send(), send()]);
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    expect(results.map(({ body }) => body.processed).sort()).toEqual([0, 1]);
    expect(mockNotify).toHaveBeenCalledTimes(2);
    expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ reminder_sent_at: expect.any(String) }));
  });
});
