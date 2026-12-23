import { Hyper, redirect } from "@hyper/core";
import { compress } from "@hyper/compress";
import { contextStorage } from "@hyper/context-storage";
import { cors } from "@hyper/cors";
import { csp } from "@hyper/csp";
import { etag } from "@hyper/etag";
import { health } from "@hyper/health";
import { hyperLog } from "@hyper/log";
import { timingPlugin } from "@hyper/timing";
import { Effect, Result } from "effect";
import { MAX_REQUEST_BODY_BYTES } from "@opendum/api/config";
import { proxyContext } from "@opendum/api/context";
import { handleInference } from "@opendum/api/handlers/inference";
import { handleModels } from "@opendum/api/handlers/models";
import { internalResponse, notFound, unknownEndpoint } from "@opendum/api/handlers/errors";
import { Chat, Messages, Responses, type Adapter } from "@opendum/api/proxy/endpoints";
import mcpConsent from "@opendum/api/src/routes/auth-mcp-consent";
import mcpLogin from "@opendum/api/src/routes/auth-mcp-login";
import startAuth from "@opendum/api/src/routes/auth-start";
import handoffAuth from "@opendum/api/src/routes/auth-handoff";
import { serveAuth } from "@opendum/api/src/routes/auth-handler";
import { serveMcp } from "@opendum/api/src/routes/mcp";
import { serveRpc } from "@opendum/api/src/routes/rpc";

type RequestHandler = (request: Request) => Response | Promise<Response>;
type RouteHandler = (context: { req: Request; body?: unknown }) => Response | Promise<Response>;

function requestRoute(handler: RequestHandler): RouteHandler {
  return ({ req }) => handler(req);
}

function registerAll(app: Hyper, path: string, handler: RouteHandler): void {
  app.get(path, handler).post(path, handler).put(path, handler).patch(path, handler).delete(path, handler);
}

function registerRaw(app: Hyper, path: string, handler: RouteHandler): void {
  const opts = { rawBody: true };
  app
    .get(path, opts, handler)
    .post(path, opts, handler)
    .put(path, opts, handler)
    .patch(path, opts, handler)
    .delete(path, opts, handler);
}

function serveFallback(request: Request): Response {
  const pathname = new URL(request.url).pathname;
  if (pathname === "/v1" || pathname.startsWith("/v1/")) return unknownEndpoint();
  return notFound();
}

async function serveModels(request: Request): Promise<Response> {
  const program = Effect.gen(function* () {
    const context = yield* Effect.promise(() => proxyContext());
    return yield* Effect.promise(() => handleModels(request, context));
  });
  return Effect.runPromise(
    program.pipe(
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          void Effect.runFork(
            Effect.logError("model listing failed").pipe(Effect.annotateLogs({ cause: String(cause) }))
          );
          return internalResponse("openai", "Failed to list models");
        })
      )
    )
  );
}

async function serveInference(request: Request, body: unknown, endpoint: Adapter): Promise<Response> {
  const program = Effect.gen(function* () {
    const context = yield* Effect.promise(() => proxyContext());
    return yield* Effect.promise(() => handleInference(request, body, context, endpoint));
  });
  return Effect.runPromise(
    program.pipe(
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          void Effect.runFork(
            Effect.logError("unhandled inference error").pipe(
              Effect.annotateLogs({ endpoint: endpoint.endpoint, cause: String(cause) }))
          );
          return internalResponse(endpoint.format);
        })
      )
    )
  );
}


function warmup(): void {
  if (!process.env.DATABASE_URL) return;

  Effect.runFork(
    Effect.gen(function* () {
      const startedAt = performance.now();
      const { registry } = yield* Effect.promise(() => import("@opendum/api/web/lib/proxy/models"));
      yield* Effect.tryPromise({ try: () => proxyContext(), catch: (cause) => cause });
      yield* Effect.log(
        `[api] warmup ready with ${registry.allModels().length} models in ${Math.round(performance.now() - startedAt)}ms`
      );
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logError("[api] warmup failed").pipe(Effect.annotateLogs({ cause: String(cause) }))
      )
    )
  );
}

const chat = new Chat();
const responses = new Responses();
const messages = new Messages();

function configuredWebOrigin(): string[] {
  const source = process.env.WEB?.trim();
  if (!source) return [];
  const parsed = Result.try({ try: () => new URL(source), catch: () => null });
  return Result.isFailure(parsed) ? [] : [parsed.success.origin];
}

const ALLOWED_ORIGINS = new Set([
  "https://opendum.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  ...configuredWebOrigin(),
]);

const app = new Hyper({
  name: "opendum-api",
  port: Number(process.env.PORT ?? 4001),
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  security: {
    bodyLimitBytes: MAX_REQUEST_BODY_BYTES,
    requestTimeoutMs: 0,
  },
})
  .use(
    cors({
      origin: (origin) => ALLOWED_ORIGINS.has(origin),
      methods: ["GET", "POST", "OPTIONS"],
      headers: ["content-type", "authorization"],
      credentials: true,
      exposeHeaders: ["www-authenticate", "x-provider-account-id"],
      maxAge: 86400,
    })
  )
  .use(csp())
  .use(contextStorage())
  .use(timingPlugin())
  .use(etag())
  .use(compress())
  .use(hyperLog({ service: "opendum-api" }))
  .use(health({ path: "/health", livenessPath: false, readinessPath: false }))
  .get("/", () => redirect("/v1", 308))
  .get("/v1/models", ({ req }) => serveModels(req))
  .post("/v1/chat/completions", ({ req, body }) => serveInference(req, body, chat))
  .post("/v1/responses", ({ req, body }) => serveInference(req, body, responses))
  .post("/v1/messages", ({ req, body }) => serveInference(req, body, messages))
  .get("/api/auth/start", requestRoute(startAuth))
  .get("/api/auth/handoff", requestRoute(handoffAuth))
  .get("/api/auth/mcp-login", requestRoute(mcpLogin))
  .get("/api/auth/mcp-consent", requestRoute(mcpConsent));

registerRaw(app, "/api/auth", requestRoute(serveAuth));
registerRaw(app, "/api/auth/*", requestRoute(serveAuth));
registerRaw(app, "/.well-known/*", requestRoute(serveAuth));
registerRaw(app, "/mcp", requestRoute(serveMcp));
registerRaw(app, "/rpc", requestRoute(serveRpc));
registerRaw(app, "/rpc/*", requestRoute(serveRpc));
registerAll(app, "/v1", requestRoute(serveFallback));
registerAll(app, "/v1/", requestRoute(serveFallback));
registerAll(app, "/v1/*", requestRoute(serveFallback));
registerAll(app, "/*", requestRoute(serveFallback));

if (import.meta.main) {
  warmup();
}

export default app;
