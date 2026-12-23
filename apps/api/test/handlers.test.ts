import { describe, expect, it } from "bun:test";
import type { ProxyContext } from "@opendum/api/proxy/context";
import { Chat, Messages } from "@opendum/api/proxy/endpoints";
import { handleInference } from "@opendum/api/handlers/inference";
import { handleModels } from "@opendum/api/handlers/models";
import { raise } from "@opendum/platform/raise";

function fakeContext(overrides: Partial<ProxyContext> = {}): ProxyContext {
  return {
    service: {
      handle: async () => new Response("{}", { status: 200 }),
    },
    ...overrides,
  } as unknown as ProxyContext;
}

function postRequest(path: string, body: string): Request {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

describe("handleInference", () => {
  it("rejects invalid JSON with an openai envelope", async () => {
    const response = await handleInference(
      postRequest("/v1/chat/completions", "not json"),
      "not json",
      fakeContext(),
      new Chat()
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { type: string } };
    expect(body.error.type).toBe("invalid_request_error");
  });

  it("rejects invalid JSON with an anthropic envelope", async () => {
    const response = await handleInference(
      postRequest("/v1/messages", "not json"),
      "not json",
      fakeContext(),
      new Messages()
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { type: string; error: { type: string } };
    expect(body.type).toBe("error");
    expect(body.error.type).toBe("invalid_request_error");
  });

  it("parses a string raw body before calling the service", async () => {
    let received: Record<string, unknown> | undefined;
    const context = fakeContext({
      service: {
        handle: async (_endpoint: unknown, body: unknown) => {
          received = body as Record<string, unknown>;
          return new Response("{}", { status: 200 });
        },
      } as unknown as ProxyContext["service"],
    });
    const response = await handleInference(
      postRequest("/v1/chat/completions", "{\"model\":\"gpt-4o\"}"),
      "{\"model\":\"gpt-4o\"}",
      context,
      new Chat()
    );
    expect(response.status).toBe(200);
    expect(received).toEqual({ model: "gpt-4o" });
  });

  it("returns a structured 500 when the service throws", async () => {
    const failing = fakeContext({
      service: {
        handle: async () => {
          raise(new Error("service exploded"));
        },
      } as unknown as ProxyContext["service"],
    });
    const response = await handleInference(
      postRequest("/v1/chat/completions", "{}"),
      {},
      failing,
      new Chat()
    );
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { type: string; message: string } };
    expect(body.error.type).toBe("api_error");
    expect(body.error.message).toBe("Internal server error");
  });
});

describe("handleModels", () => {
  it("returns a structured 500 when model listing throws", async () => {
    const failing = fakeContext({
      auth: {
        validateKey: () => {
          raise(new Error("auth exploded"));
        },
      } as unknown as ProxyContext["auth"],
    });
    const request = new Request("http://localhost/v1/models", {
      method: "GET",
      headers: { authorization: "Bearer key" },
    });
    const response = await handleModels(request, failing);
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { type: string; message: string } };
    expect(body.error.type).toBe("api_error");
    expect(body.error.message).toBe("Failed to list models");
  });
});
