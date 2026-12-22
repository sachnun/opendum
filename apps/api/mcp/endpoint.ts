import { Effect, Result } from "effect";
import { InvalidTokenError, identityFromAuthInfo, verifyOpendumToken } from "@opendum/api/mcp/auth";
import { createMcpServer, runWithMcpAuth } from "@opendum/api/mcp/server";
import type { McpContext, McpRequestAuth } from "@opendum/api/mcp/types";
import { oauthIssuer } from "@opendum/api/web/lib/oauth";
import type { McpServer } from "@hyper/mcp";

const cachedServers = new WeakMap<McpContext, McpServer>();

function serverFor(context: McpContext): McpServer {
  const cached = cachedServers.get(context);
  if (cached) return cached;
  const server = createMcpServer(context);
  cachedServers.set(context, server);
  return server;
}

function metadataUrl(): string {
  return `${oauthIssuer()}/.well-known/oauth-protected-resource/mcp`;
}

function json(body: unknown, status: number, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function challenge(error?: string, description?: string): Response {
  const parts = [`resource_metadata="${metadataUrl()}"`];
  if (error) parts.push(`error="${error}"`);
  if (description) parts.push(`error_description="${description.replace(/"/g, "'")}"`);
  return json(
    { error: error ?? "unauthorized", ...(description ? { error_description: description } : {}) },
    401,
    { "www-authenticate": `Bearer ${parts.join(", ")}` }
  );
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  const [scheme, ...rest] = header.split(" ");
  if (scheme?.toLowerCase() !== "bearer") return null;
  const token = rest.join(" ").trim();
  return token || null;
}

export async function serveMcpWithAuth(
  server: McpServer,
  request: Request,
  auth: McpRequestAuth
): Promise<Response> {
  return runWithMcpAuth(auth, () => server.handle(request));
}

export function mcpEndpoint(
  context: McpContext,
  server: McpServer = serverFor(context)
): (request: Request) => Promise<Response> {
  return async (request) => {
    const token = bearerToken(request);
    if (!token) return challenge();
    const verified = await Effect.runPromise(
      Effect.result(
        Effect.tryPromise({
          try: () => verifyOpendumToken(context, token),
          catch: (cause) => cause,
        })
      )
    );
    if (Result.isFailure(verified)) {
      const error = verified.failure;
      if (error instanceof InvalidTokenError) return challenge("invalid_token", error.message);
      return json({ error: "server_error", error_description: "Authentication service unavailable" }, 500);
    }
    const authInfo = verified.success;
    return serveMcpWithAuth(server, request, {
      identity: identityFromAuthInfo(authInfo),
      authHeader: `Bearer ${authInfo.token}`,
    });
  };
}
