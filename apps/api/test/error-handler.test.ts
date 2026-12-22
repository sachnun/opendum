import { describe, expect, it } from "bun:test";
import {
  errorEnvelope,
  formatPath,
  inferencePath,
  internalResponse,
  invalidBodyResponse,
  notFound,
  unknownEndpoint,
} from "@opendum/api/handlers/errors";

describe("error envelopes", () => {
  it("formats openai errors with the error object", () => {
    expect(errorEnvelope("openai", "boom", "api_error")).toEqual({
      error: { message: "boom", type: "api_error", param: null, code: null },
    });
  });

  it("keeps the openai param and code when present", () => {
    expect(errorEnvelope("openai", "bad model", "invalid_request_error", { param: "model", code: "invalid_model" }))
      .toEqual({
        error: { message: "bad model", type: "invalid_request_error", param: "model", code: "invalid_model" },
      });
  });

  it("formats anthropic errors with the error envelope", () => {
    expect(errorEnvelope("anthropic", "boom", "api_error")).toEqual({
      type: "error",
      error: { type: "api_error", message: "boom" },
      request_id: null,
    });
  });

  it("selects the anthropic format only for /v1/messages", () => {
    expect(formatPath("/v1/messages")).toBe("anthropic");
    expect(formatPath("/v1/chat/completions")).toBe("openai");
    expect(formatPath("/v1/responses")).toBe("openai");
  });

  it("matches every /v1 path", () => {
    expect(inferencePath("/v1")).toBe(true);
    expect(inferencePath("/v1/messages")).toBe(true);
    expect(inferencePath("/health")).toBe(false);
    expect(inferencePath("/v10")).toBe(false);
  });
});

describe("response helpers", () => {
  it("converts internal failures into an openai error body", async () => {
    const response = internalResponse("openai");
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      error: { type: "api_error", message: "Internal server error" },
    });
  });

  it("uses the anthropic envelope for messages", async () => {
    const response = internalResponse("anthropic");
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({
      type: "error",
      error: { type: "api_error", message: "Internal server error" },
    });
  });

  it("formats invalid body responses per endpoint", async () => {
    const openai = invalidBodyResponse("openai");
    expect(openai.status).toBe(400);
    expect(await openai.json()).toMatchObject({
      error: { type: "invalid_request_error", message: "Invalid JSON in request body" },
    });

    const anthropic = invalidBodyResponse("anthropic");
    expect(anthropic.status).toBe(400);
    expect(await anthropic.json()).toMatchObject({
      type: "error",
      error: { type: "invalid_request_error", message: "Invalid JSON in request body" },
    });
  });

  it("formats unknown endpoint and not found responses", async () => {
    const unknown = unknownEndpoint();
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ error: { message: "Unknown API endpoint." } });

    const missing = notFound();
    expect(missing.status).toBe(404);
    expect(await missing.json()).toMatchObject({ error: { message: "Not Found" } });
  });
});
