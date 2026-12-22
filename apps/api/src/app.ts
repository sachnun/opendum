import {
  Hyper,
  redirect,
  type BunRouteHandler,
  type BunRoutes,
  type HyperApp,
} from "@hyper/core";
import { Effect } from "effect";
import { MAX_REQUEST_BODY_BYTES } from "@opendum/api/config";
import { proxyContext } from "@opendum/api/context";
import { handleInference } from "@opendum/api/handlers/inference";
import { handleModels } from "@opendum/api/handlers/models";
import { internalResponse, notFound, unknownEndpoint } from "@opendum/api/handlers/errors";
import { Chat, Messages, Responses, type Adapter } from "@opendum/api/proxy/endpoints";
import { contextStorage } from "@hyper/context-storage";
import { health } from "@hyper/health";
import { hyperLog } from "@hyper/log";
import { corsPlugin, finalizeCors } from "@opendum/api/src/plugins/cors";
import { cspPlugin, finalizeCsp } from "@opendum/api/src/plugins/csp";
import { httpPlugin, rawRequest, withCacheHeaders } from "@opendum/api/src/plugins/http";
import { installShutdownHandlers, lifecyclePlugin, warmup } from "@opendum/api/src/plugins/lifecycle";
import { requestIdPlugin } from "@opendum/api/src/plugins/request-id";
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

function rawRoute(handler: RequestHandler): RouteHandler {
  return ({ req }) => handler(rawRequest(req));
}

function registerAll(app: Hyper, path: string, handler: RouteHandler): void {
  app.get(path, handler).post(path, handler).put(path, handler).patch(path, handler).delete(path, handler);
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
              Effect.annotateLogs({ endpoint: endpoint.endpoint, cause: String(cause) })
            )
          );
          return internalResponse(endpoint.format);
        })
      )
    )
  );
}

const chat = new Chat();
const responses = new Responses();
const messages = new Messages();

const app = new Hyper({
  name: "opendum-api",
  port: Number(process.env.PORT ?? 4001),
  maxRequestBodySize: MAX_REQUEST_BODY_BYTES,
  security: {
    bodyLimitBytes: MAX_REQUEST_BODY_BYTES,
    requestTimeoutMs: 0,
  },
})
  .use(corsPlugin)
  .use(cspPlugin)
  .use(httpPlugin)
  .use(contextStorage())
  .use(requestIdPlugin)
  .use(hyperLog({ service: "opendum-api" }))
  .use(lifecyclePlugin)
  .use(health({ path: "/health", livenessPath: false, readinessPath: false }))
  .get("/", () => redirect("/v1", 308))
  .get("/v1/models", ({ req }) => serveModels(req))
  .post("/v1/chat/completions", ({ req, body }) => serveInference(req, body, chat))
  .post("/v1/responses", ({ req, body }) => serveInference(req, body, responses))
  .post("/v1/messages", ({ req, body }) => serveInference(req, body, messages))
  .get("/api/auth/start", requestRoute(startAuth))
  .get("/api/auth/handoff", requestRoute(handoffAuth));

registerAll(app, "/api/auth", rawRoute(serveAuth));
registerAll(app, "/api/auth/*", rawRoute(serveAuth));
registerAll(app, "/.well-known/*", rawRoute(serveAuth));
registerAll(app, "/mcp", rawRoute(serveMcp));
registerAll(app, "/rpc", rawRoute(serveRpc));
registerAll(app, "/rpc/*", rawRoute(serveRpc));
registerAll(app, "/v1", requestRoute(serveFallback));
registerAll(app, "/v1/", requestRoute(serveFallback));
registerAll(app, "/v1/*", requestRoute(serveFallback));
registerAll(app, "/*", requestRoute(serveFallback));

function finalizeResponse(request: Request, response: Response): Response | Promise<Response> {
  const cached = withCacheHeaders(request, response);
  const cspResult = finalizeCsp(request, cached);
  if (cspResult instanceof Promise) return cspResult.then((next) => finalizeCors(request, next));
  return finalizeCors(request, cspResult);
}

function wrapRouteHandler(handler: BunRouteHandler): BunRouteHandler {
  return (request) => {
    const result = handler(request);
    if (result instanceof Response) return finalizeResponse(request, result);
    return result.then((response) => finalizeResponse(request, response));
  };
}

function wrapRouteEntry(entry: Response | BunRouteHandler): Response | BunRouteHandler {
  if (entry instanceof Response) return (request) => finalizeResponse(request, entry.clone());
  return wrapRouteHandler(entry);
}

function wrapRoutes(routes: BunRoutes): BunRoutes {
  const wrapped: BunRoutes = {};
  for (const [path, value] of Object.entries(routes)) {
    if (typeof value === "function" || value instanceof Response) {
      wrapped[path] = wrapRouteEntry(value);
      continue;
    }
    const methods: Record<string, Response | BunRouteHandler> = {};
    for (const [method, entry] of Object.entries(value)) {
      methods[method] = wrapRouteEntry(entry);
    }
    wrapped[path] = methods;
  }
  return wrapped;
}

function wrapApp(built: HyperApp): HyperApp {
  return {
    ...built,
    routes: wrapRoutes(built.routes),
    fetch: (request: Request) => {
      const result = built.fetch(request);
      if (result instanceof Response) return finalizeResponse(request, result);
      return result.then((response) => finalizeResponse(request, response));
    },
  };
}

function lazyWrapApp(app: Hyper): () => HyperApp {
  const rawBuild = app.build.bind(app);
  let wrapped: HyperApp | undefined;
  return () => {
    wrapped ??= wrapApp(rawBuild());
    return wrapped;
  };
}

const buildWrapped = lazyWrapApp(app);
app.build = buildWrapped;
Object.defineProperty(app, "fetch", {
  configurable: true,
  value: (request: Request) => buildWrapped().fetch(request),
});

if (import.meta.main) {
  warmup();
  installShutdownHandlers();
}

export default app;
