import { Result } from "effect";
import type { HyperPlugin, Middleware } from "@hyper/core";
import { MAX_REQUEST_BODY_BYTES } from "@opendum/api/config";
import { errorEnvelope, formatPath, invalidBodyResponse, jsonResponse } from "@opendum/api/handlers/errors";

const HARDCODED_ORIGINS = ["https://opendum.com", "http://localhost:3000", "http://127.0.0.1:3000"];
const INFERENCE_BODY_PATHS = new Set(["/v1/chat/completions", "/v1/responses", "/v1/messages"]);
const RAW_BODY_PREFIXES = ["/rpc", "/api/auth", "/.well-known/"];
const RAW_BODY_PATHS = new Set(["/mcp", "/rpc", "/api/auth"]);
const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS = "content-type, authorization";
const EXPOSED_HEADERS = "www-authenticate, x-provider-account-id";
const MAX_AGE = "86400";

const rawRequests = new WeakMap<Request, Request>();

function configuredWebOrigin(): string | null {
  const source = process.env.WEB?.trim();
  if (!source) return null;
  const parsed = Result.try({ try: () => new URL(source), catch: () => null });
  if (Result.isFailure(parsed)) return null;
  const url = parsed.success;
  return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
}

function isAuthPath(pathname: string): boolean {
  return pathname === "/api/auth" || pathname.startsWith("/api/auth/") || pathname.startsWith("/.well-known/");
}

function originAllowed(origin: string, pathname: string): boolean {
  if (HARDCODED_ORIGINS.includes(origin)) return true;
  return isAuthPath(pathname) && configuredWebOrigin() === origin;
}

function appendsVary(headers: Headers, value: string): void {
  const current = headers.get("vary");
  if (!current) {
    headers.set("vary", value);
    return;
  }
  const parts = current.split(",").map((part) => part.trim().toLowerCase());
  if (!parts.includes(value.toLowerCase())) headers.set("vary", `${current}, ${value}`);
}

function applyResponseHeaders(headers: Headers, pathname: string, origin: string | null, allowed: boolean): void {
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

  if (origin && allowed) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-credentials", "true");
    headers.set("access-control-expose-headers", EXPOSED_HEADERS);
    appendsVary(headers, "origin");
  }
}

export function withHttpHeaders(request: Request, response: Response): Response {
  const pathname = new URL(request.url).pathname;
  const origin = request.headers.get("origin");
  const allowed = origin !== null && originAllowed(origin, pathname);
  const headers = new Headers(response.headers);
  applyResponseHeaders(headers, pathname, origin, allowed);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function preflight(request: Request, origin: string | null, allowed: boolean): Response {
  const headers = new Headers();
  if (origin && allowed) {
    headers.set("access-control-allow-origin", origin);
    headers.set("access-control-allow-credentials", "true");
    headers.set("access-control-allow-methods", ALLOWED_METHODS);
    headers.set("access-control-allow-headers", ALLOWED_HEADERS);
    headers.set("access-control-expose-headers", EXPOSED_HEADERS);
    headers.set("access-control-max-age", MAX_AGE);
    headers.set("vary", "origin");
  }
  return withHttpHeaders(request, new Response(null, { status: 204, headers }));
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
    return withHttpHeaders(request, tooLargeResponse(format));
  }
  const text = await request.clone().text();
  const parsed = Result.try({ try: () => JSON.parse(text), catch: () => null });
  if (Result.isFailure(parsed)) return withHttpHeaders(request, invalidBodyResponse(format));
  return undefined;
}

export const httpMiddleware: Middleware = async ({ req, next }) => {
  const output = await next();
  if (output instanceof Response) return withHttpHeaders(req, output);
  return output;
};

export const httpPlugin: HyperPlugin = {
  name: "opendum-http",
  request: {
    async preRoute({ req }) {
      const pathname = new URL(req.url).pathname;
      const origin = req.headers.get("origin");
      if (req.method === "OPTIONS") {
        return preflight(req, origin, origin !== null && originAllowed(origin, pathname));
      }
      if (hasBody(req.method) && requiresRawBody(pathname)) {
        rawRequests.set(req, req.clone());
      }
      return rejectInvalidInferenceBody(req, pathname);
    },
  },
};
