import { Effect, Result } from "effect";
import type { ProxyContext } from "@opendum/api/proxy/context";
import { sessionKey } from "@opendum/api/proxy/service";
import type { Adapter } from "@opendum/api/proxy/endpoints";
import { invalidBodyResponse, internalResponse } from "@opendum/api/handlers/errors";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseBody(rawBody: unknown): Record<string, unknown> | null {
  if (isRecord(rawBody)) return rawBody;
  if (typeof rawBody !== "string") return null;
  const parsed = Result.try({ try: () => JSON.parse(rawBody) as unknown, catch: () => null });
  if (Result.isFailure(parsed)) return null;
  return isRecord(parsed.success) ? parsed.success : null;
}

export async function handleInference(
  request: Request,
  rawBody: unknown,
  context: ProxyContext,
  endpoint: Adapter
): Promise<Response> {
  const body = parseBody(rawBody);
  if (!body) return invalidBodyResponse(endpoint.format);

  const program = Effect.gen(function* () {
    const authHeader = request.headers.get("authorization") ?? request.headers.get("x-api-key") ?? "";
    const sessionId = sessionKey(request, body);
    return yield* Effect.promise(() => context.service.handle(endpoint, body, authHeader, sessionId, request));
  });

  return Effect.runPromise(
    program.pipe(
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          void Effect.runFork(
            Effect.logError("inference request failed").pipe(
              Effect.annotateLogs({
                endpoint: endpoint.endpoint,
                cause: String(cause),
              })
            )
          );
          return internalResponse(endpoint.format);
        })
      ),
      Effect.withSpan("handleInference", { attributes: { endpoint: endpoint.endpoint } })
    )
  );
}
