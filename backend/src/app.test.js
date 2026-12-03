import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "./app.js";

const productionOrigin = "https://katarunganhub.vercel.app";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("WEB_ORIGIN", productionOrigin);
});

afterEach(() => vi.unstubAllEnvs());

function preflight(origin) {
  return request(createApp()).options("/users")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "authorization,content-type");
}

describe("API CORS policy", () => {
  it("preserves the health check with no Origin header", async () => {
    const res = await request(createApp()).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers.vary).toContain("Origin");
  });

  it("runs API authentication when Origin is absent", async () => {
    const res = await request(createApp()).get("/users");
    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("allows the configured production frontend while preserving API authentication", async () => {
    const res = await request(createApp()).get("/users").set("Origin", productionOrigin);
    expect(res.status).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(productionOrigin);
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
    expect(res.headers.vary).toContain("Origin");
  });

  it.each([
    "https://untrusted.example",
    "https://another-site.vercel.app",
    "https://katarunganhub.vercel.app.untrusted.example",
    "https://localhost.untrusted.example",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "null",
    "",
  ])("rejects unauthorized Origin %j before routing", async (origin) => {
    const res = await request(createApp()).get("/health").set("Origin", origin);
    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers["access-control-allow-credentials"]).toBeUndefined();
  });

  it.each(["http://localhost:3000", "http://127.0.0.2:3000", "http://[::1]:3000"])(
    "rejects the configured loopback origin %s in production",
    async (origin) => {
      vi.stubEnv("WEB_ORIGIN", origin);
      const res = await request(createApp()).get("/health").set("Origin", origin);
      expect(res.status).toBe(403);
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    },
  );

  it("allows only explicitly configured localhost origins in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("WEB_ORIGIN", "http://localhost:3000, http://127.0.0.1:3001");
    const app = createApp();

    for (const origin of ["http://localhost:3000", "http://127.0.0.1:3001"]) {
      const res = await request(app).get("/health").set("Origin", origin);
      expect(res.status).toBe(200);
      expect(res.headers["access-control-allow-origin"]).toBe(origin);
    }
    const res = await request(app).get("/health").set("Origin", "http://localhost:3001");
    expect(res.status).toBe(403);
  });

  it.each([undefined, "*"])("fails closed when WEB_ORIGIN is %j", async (value) => {
    vi.stubEnv("WEB_ORIGIN", value);
    const res = await request(createApp()).get("/health").set("Origin", productionOrigin);
    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers an authorized preflight with the required CORS headers", async () => {
    const res = await preflight(productionOrigin);
    expect(res.status).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(productionOrigin);
    expect(res.headers["access-control-allow-methods"].split(",")).toContain("POST");
    expect(res.headers["access-control-allow-headers"]).toBe("authorization,content-type");
    expect(res.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("rejects an unauthorized preflight without granting CORS access", async () => {
    const res = await preflight("https://untrusted.example");
    expect(res.status).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
    expect(res.headers["access-control-allow-methods"]).toBeUndefined();
  });
});
