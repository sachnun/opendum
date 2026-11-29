import { describe, expect, it } from "bun:test";
import { mockEvent } from "h3";
import config from "@opendum/api/nitro.config";

import health from "@opendum/api/routes/health.get";
import fallback from "@opendum/api/routes/[...]";

describe("routes", () => {
  it("reports health", async () => {
    const response = (await health(mockEvent("/health"))) as Response;
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("returns an unknown endpoint error for /v1", async () => {
    const response = (await fallback(mockEvent("/v1"))) as Response;
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Unknown API endpoint." } });
  });

  it("returns an unknown endpoint error for unmatched /v1 paths", async () => {
    const response = (await fallback(mockEvent("/v1/unknown"))) as Response;
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Unknown API endpoint." } });
  });

  it("returns not found for other unmatched paths", async () => {
    const response = (await fallback(mockEvent("/nope"))) as Response;
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Not Found" } });
  });
});

describe("config", () => {
  it("allows credentialed CORS from the web app origins", () => {
    expect(config.routeRules?.["/**"]).toMatchObject({
      cors: {
        origin: ["https://opendum.com", "http://localhost:3000", "http://127.0.0.1:3000"],
        methods: ["GET", "POST", "OPTIONS"],
        allowHeaders: ["content-type", "authorization"],
        exposeHeaders: ["www-authenticate", "x-provider-account-id"],
        credentials: true,
        maxAge: "86400",
      },
    });
  });

  it("redirects the root to /v1", () => {
    expect(config.routeRules?.["/"]).toMatchObject({ redirect: { to: "/v1", status: 308 } });
  });

  it("declares cache headers in route rules instead of handlers", () => {
    expect(config.routeRules?.["/v1/models"]).toMatchObject({
      headers: { "cache-control": "private, max-age=30, stale-while-revalidate=60", vary: "authorization" },
    });
    expect(config.routeRules?.["/v1/**"]).toMatchObject({ headers: { "cache-control": "no-store" } });
    expect(config.routeRules?.["/rpc/**"]).toMatchObject({ headers: { "cache-control": "no-store" } });
    expect(config.routeRules?.["/api/auth/**"]).toMatchObject({ headers: { "cache-control": "no-store" } });
    expect(config.routeRules?.["/health"]).toMatchObject({ headers: { "cache-control": "no-store" } });
  });
});
