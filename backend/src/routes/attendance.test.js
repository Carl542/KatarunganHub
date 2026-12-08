import { describe, it, expect, vi, beforeEach } from "vitest";
import express from "express";
import request from "supertest";
import { makePdf, png } from "../test/fixtures/uploads.js";

const mockSelect = vi.fn();
const mockInsert = vi.fn();
const mockCaseSingle = vi.fn();
const mockRecordSingle = vi.fn();
const mockStorageUpload = vi.fn();
const mockStorageDownload = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    storage: {
      from: () => ({ upload: mockStorageUpload, download: mockStorageDownload }),
    },
    from: (table) => {
      if (table === "attendance_records") {
        return {
          select: () => ({ eq: () => ({ single: mockRecordSingle, order: mockSelect }) }),
          insert: mockInsert,
        };
      }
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

const { default: attendanceRouter } = await import("./attendance.js");

function buildTestApp(user) {
  const app = express();
  app.use(express.json());
  app.use((req, res, next) => {
    req.user = user;
    next();
  });
  app.use("/complaints/:complaintId/attendance", attendanceRouter);
  return app;
}

describe("attendance sub-resource", () => {
  beforeEach(() => {
    mockSelect.mockReset();
    mockInsert.mockReset();
    mockCaseSingle.mockReset();
    mockRecordSingle.mockReset();
    mockStorageUpload.mockReset();
    mockStorageDownload.mockReset();
    mockCaseSingle.mockResolvedValue({
      data: { id: "case-1", complainant_id: "u1", respondent_id: "u2" },
      error: null,
    });
  });

  it("rejects non-staff roles", async () => {
    const res = await request(buildTestApp({ id: "u1", role: "complainant" }))
      .post("/complaints/case-1/attendance")
      .send({ scheduleId: "sched-1", complainantAttendance: "Present", respondentAttendance: "Absent" });
    expect(res.status).toBe(403);
  });

  it("records attendance for staff", async () => {
    mockInsert.mockReturnValue({
      select: () => ({
        single: () => Promise.resolve({ data: { id: "att-1" }, error: null }),
      }),
    });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/attendance")
      .send({ scheduleId: "sched-1", complainantAttendance: "Present", respondentAttendance: "Absent" });

    expect(res.status).toBe(201);
    expect(mockInsert).toHaveBeenCalledWith(
      expect.objectContaining({ complaint_id: "case-1", recorded_by: "sec-1" })
    );
  });

  it("lists attendance records for a case", async () => {
    mockSelect.mockResolvedValue({ data: [{ id: "att-1" }], error: null });

    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" })).get(
      "/complaints/case-1/attendance"
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it("sanitizes the display filename and uses a unique storage key for each snapshot", async () => {
    mockStorageUpload.mockResolvedValue({ error: null });
    mockInsert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "att-1" } }) }) });
    const app = buildTestApp({ id: "sec-1", role: "secretary" });
    for (let upload = 0; upload < 2; upload++) {
      const res = await request(app).post("/complaints/case-1/attendance")
        .attach("file", png, { filename: "Hearing #1 (final).PNG", contentType: "image/png" });
      expect(res.status).toBe(201);
    }
    const paths = mockStorageUpload.mock.calls.map(([path]) => path);
    expect(new Set(paths).size).toBe(2);
    for (const path of paths) {
      expect(path).toMatch(/^case-1\/attendance-[a-f0-9-]{36}\.png$/);
      expect(mockStorageUpload).toHaveBeenCalledWith(path, png, { contentType: "image/png" });
      expect(mockInsert).toHaveBeenCalledWith(expect.objectContaining({
        attachment_path: path,
        original_filename: "Hearing _1 _final_.png",
      }));
    }
  });

  it("accepts 10 MB and rejects 10 MB plus one byte", async () => {
    const limit = 10 * 1024 * 1024;
    const padding = limit - makePdf().length;
    const growth = makePdf(padding).length - limit;
    const pdf = makePdf(padding - growth);
    expect(pdf.length).toBe(limit);
    mockStorageUpload.mockResolvedValue({ error: null });
    mockInsert.mockReturnValue({ select: () => ({ single: async () => ({ data: { id: "att-1" } }) }) });
    const app = buildTestApp({ id: "sec-1", role: "secretary" });
    const accepted = await request(app).post("/complaints/case-1/attendance")
      .attach("file", pdf, "evidence.pdf");
    expect(accepted.status).toBe(201);

    const rejected = await request(app).post("/complaints/case-1/attendance")
      .attach("file", Buffer.concat([pdf, Buffer.from("\n")]), "evidence.pdf");
    expect(rejected.status).toBe(413);
    expect(mockStorageUpload).toHaveBeenCalledTimes(1);
    expect(mockInsert).toHaveBeenCalledTimes(1);
  });

  it("rejects a file that does not match its declared image type", async () => {
    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/attendance")
      .attach("file", makePdf(), { filename: "snapshot.png", contentType: "image/png" });
    expect(res.status).toBe(415);
    expect(mockStorageUpload).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it("rejects a multipart file field sent as text", async () => {
    const res = await request(buildTestApp({ id: "sec-1", role: "secretary" }))
      .post("/complaints/case-1/attendance")
      .field("file", "not an attachment");
    expect(res.status).toBe(400);
    expect(mockStorageUpload).not.toHaveBeenCalled();
    expect(mockInsert).not.toHaveBeenCalled();
  });

  it.each([
    ["case-1", 200],
    ["other-case", 404],
  ])("checks that an attachment belongs to the requested case (%s)", async (complaintId, status) => {
    mockRecordSingle.mockResolvedValue({
      data: { complaint_id: complaintId, attachment_path: "stored-file.png" },
    });
    mockStorageDownload.mockResolvedValue({ data: new Blob([png]) });
    const res = await request(buildTestApp({ id: "u1", role: "complainant" }))
      .get("/complaints/case-1/attendance/att-1/attachment");

    expect(res.status).toBe(status);
    expect(mockStorageDownload).toHaveBeenCalledTimes(status === 200 ? 1 : 0);
    if (status === 200) {
      expect(mockStorageDownload).toHaveBeenCalledWith("stored-file.png");
      expect(res.headers["content-disposition"]).toMatch(/^attachment;/);
    }
  });
});
