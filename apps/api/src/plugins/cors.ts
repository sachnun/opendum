import { Result } from "effect";
import type { HyperPlugin } from "@hyper/core";
import { cors } from "@hyper/cors";

const HARDCODED_ORIGINS = ["https://opendum.com", "http://localhost:3000", "http://127.0.0.1:3000"];

function configuredWebOrigin(): string | null {
  const source = process.env.WEB?.trim();
  if (!source) return null;
  const parsed = Result.try({ try: () => new URL(source), catch: () => null });
  if (Result.isFailure(parsed)) return null;
  const url = parsed.success;
  return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
}

function originAllowed(origin: string): boolean {
  return HARDCODED_ORIGINS.includes(origin) || configuredWebOrigin() === origin;
}

const baseCors = cors({
  origin: originAllowed,
  methods: ["GET", "POST", "OPTIONS"],
  headers: ["content-type", "authorization"],
  credentials: true,
  exposeHeaders: ["www-authenticate", "x-provider-account-id"],
  maxAge: 86400,
});

export const corsPlugin: HyperPlugin = {
  ...baseCors,
  request: {
    preRoute: baseCors.request?.preRoute,
  },
};

export function finalizeCors(request: Request, response: Response): Response | Promise<Response> {
  if (request.method === "OPTIONS" && request.headers.has("access-control-request-method")) return response;
  const after = baseCors.request?.after;
  if (!after) return response;
  const result = after({ req: request, ctx: {}, res: response });
  if (result instanceof Promise) return result.then(() => response);
  return response;
}
