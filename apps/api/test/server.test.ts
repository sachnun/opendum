import { describe, expect, it } from "bun:test";
import app from "@opendum/api/src/app";

function request(path: string, init?: RequestInit): Promise<Response> | Response {
  return app.fetch(new Request(`http://localhost${path}`, init));
}

describe("routes", () => {
  it("reports health", async () => {
    const response = await request("/health");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; uptimeMs: number; checks: Record<string, unknown> };
    expect(body.status).toBe("ok");
    expect(body.checks).toEqual({});
    expect(body.uptimeMs).toBeGreaterThanOrEqual(0);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("propagates request IDs", async () => {
    const incoming = await request("/", { headers: { "x-request-id": "req-test-123" } });
    expect(incoming.headers.get("x-request-id")).toBe("req-test-123");

    const generated = await request("/");
    expect(generated.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("redirects the root to /v1", async () => {
    const response = await request("/");
    expect(response.status).toBe(308);
    expect(response.headers.get("location")).toBe("/v1");
  });

  it("returns an unknown endpoint error for /v1", async () => {
    const response = await request("/v1");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Unknown API endpoint." } });
  });

  it("returns an unknown endpoint error for unmatched /v1 paths", async () => {
    const response = await request("/v1/unknown");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Unknown API endpoint." } });
  });

  it("routes mcp login and consent without an authorization request to a bad request", async () => {
    const login = await request("/api/auth/mcp-login");
    expect(login.status).toBe(400);
    const consent = await request("/api/auth/mcp-consent");
    expect(consent.status).toBe(400);
  });

  it("returns not found for other unmatched paths", async () => {
    const response = await request("/nope");
    expect(response.status).toBe(404);
    expect(await response.json()).toMatchObject({ error: { message: "Not Found" } });
  });
});

describe("http behavior", () => {
  it("allows credentialed CORS from the web app origins", async () => {
    const response = await request("/nope", {
      headers: { origin: "https://opendum.com" },
    });
    expect(response.headers.get("access-control-allow-origin")).toBe("https://opendum.com");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("access-control-expose-headers")).toBe("www-authenticate, x-provider-account-id");
    expect(response.headers.get("vary")?.toLowerCase()).toContain("origin");
    expect(response.headers.get("content-security-policy")).toContain("default-src 'none'");
  });

  it("answers CORS preflight requests", async () => {
    const response = await request("/v1/chat/completions", {
      method: "OPTIONS",
      headers: {
        origin: "http://localhost:3000",
        "access-control-request-method": "POST",
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    expect(response.headers.get("access-control-allow-methods")).toBe("GET, POST, OPTIONS");
    expect(response.headers.get("access-control-allow-headers")).toBe("content-type, authorization");
    expect(response.headers.get("access-control-max-age")).toBe("86400");
    expect(response.headers.get("cache-control")).toBeNull();
    expect(response.headers.get("content-security-policy")).toBeNull();
  });

  it("does not allow unknown origins", async () => {
    const response = await request("/health", {
      headers: { origin: "https://evil.example" },
    });
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("returns the native Hyper error for invalid JSON bodies", async () => {
    const response = await request("/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://opendum.com" },
      body: "not json",
    });
    expect(response.status).toBe(400);
    expect((await response.json()) as { error?: { code?: string } }).toMatchObject({
      error: { code: "invalid_json" },
    });
  });

  it("rejects invalid JSON on inference paths with the native Hyper envelope", async () => {
    const chat = await request("/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not json",
    });
    expect(chat.status).toBe(400);
    expect(await chat.json()).toMatchObject({ error: { code: "invalid_json" } });

    const messages = await request("/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not json",
    });
    expect(messages.status).toBe(400);
    expect(await messages.json()).toMatchObject({ error: { code: "invalid_json" } });
  });

  it("forwards raw RPC bodies to the oRPC handler instead of pre-parsing them", async () => {
    const unauthenticated = await request("/rpc/models/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ json: {} }),
    });
    expect(unauthenticated.status).toBe(401);
    expect(await unauthenticated.json()).toMatchObject({ json: { code: "UNAUTHORIZED" } });

    const malformed = await request("/rpc/models/search", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=bad" },
      body: "garbage",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ json: { code: "BAD_REQUEST" } });
  });
});
