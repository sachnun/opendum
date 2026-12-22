import { Result } from "effect";
import type { HyperPlugin } from "@hyper/core";
import { MAX_REQUEST_BODY_BYTES } from "@opendum/api/config";
import { errorEnvelope, formatPath, invalidBodyResponse, jsonResponse } from "@opendum/api/handlers/errors";

const INFERENCE_BODY_PATHS = new Set(["/v1/chat/completions", "/v1/responses", "/v1/messages"]);
const RAW_BODY_PREFIXES = ["/rpc", "/api/auth", "/.well-known/"];
const RAW_BODY_PATHS = new Set(["/mcp", "/rpc", "/api/auth"]);

const rawRequests = new WeakMap<Request, Request>();

function appendsVary(headers: Headers, value: string): void {
  const current = headers.get("vary");
  if (!current) {
    headers.set("vary", value);
    return;
  }
  const parts = current.split(",").map((part) => part.trim().toLowerCase());
  if (!parts.includes(value.toLowerCase())) headers.set("vary", `${current}, ${value}`);
}

function applyCacheHeaders(headers: Headers, pathname: string): void {
  if (pathname === "/v1/models") {
    headers.set("cache-control", "private, max-age=30, stale-while-revalidate=60");
    appendsVary(headers, "authorization");
  } else if (
    pathname === "/v1" ||
    pathname.startsWith("/v1/") ||
    pathname === "/health" ||
    pathname === "/mcp" ||
    pathname === "/rpc" ||
    pathname.startsWith("/rpc/") ||
    pathname === "/api/auth" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/.well-known/")
  ) {
    headers.set("cache-control", "no-store");
  }
}

export function withCacheHeaders(request: Request, response: Response): Response {
  const pathname = new URL(request.url).pathname;
  const headers = new Headers(response.headers);
  applyCacheHeaders(headers, pathname);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function requiresRawBody(pathname: string): boolean {
  return (
    RAW_BODY_PATHS.has(pathname) ||
    RAW_BODY_PREFIXES.some((prefix) => pathname.startsWith(prefix))
  );
}

function hasBody(method: string): boolean {
  return method !== "GET" && method !== "HEAD" && method !== "OPTIONS";
}

export function rawRequest(request: Request): Request {
  return rawRequests.get(request) ?? request;
}

function tooLargeResponse(format: "openai" | "anthropic"): Response {
  return jsonResponse(errorEnvelope(format, "Request body is too large", "invalid_request_error"), 413);
}

async function rejectInvalidInferenceBody(request: Request, pathname: string): Promise<Response | undefined> {
  if (request.method !== "POST" || !INFERENCE_BODY_PATHS.has(pathname)) return undefined;
  const format = formatPath(pathname);
  const contentLength = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
    return tooLargeResponse(format);
  }
  const text = await request.clone().text();
  const parsed = Result.try({ try: () => JSON.parse(text), catch: () => null });
  if (Result.isFailure(parsed)) return invalidBodyResponse(format);
  return undefined;
}

export const httpPlugin: HyperPlugin = {
  name: "opendum-http",
  request: {
    async preRoute({ req }) {
      const pathname = new URL(req.url).pathname;
      if (hasBody(req.method) && requiresRawBody(pathname)) {
        rawRequests.set(req, req.clone());
      }
      return rejectInvalidInferenceBody(req, pathname);
    },
  },
};
