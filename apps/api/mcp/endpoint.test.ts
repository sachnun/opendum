import { expect, test } from "bun:test";
import { Effect } from "effect";
import { emptyResult, type AuthResult } from "@opendum/auth/types";
import { mcpEndpoint } from "@opendum/api/mcp/endpoint";
import type { McpContext } from "@opendum/api/mcp/types";

process.env.BETTER_AUTH_URL ??= "http://localhost:4001/api/auth";
process.env.WEB ??= "http://localhost:3000";

const VALID_RESULT: AuthResult = {
  valid: true,
  userId: "user-1",
  apiKeyId: "key-1",
  modelAccessMode: "all",
  modelAccessList: [],
  accountAccessMode: "all",
  accountAccessList: [],
  roamingEnabled: false,
  rateLimitRules: [],
  error: "",
};

function authContext(result: AuthResult | Error): McpContext {
  return {
    auth: { validateKey: () => (result instanceof Error ? Effect.die(result) : Effect.succeed(result)) },
  } as unknown as McpContext;
}

function mcpRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost:4001/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  });
}

test("requests without a bearer token get a 401 challenge pointing at the metadata document", async () => {
  const serve = mcpEndpoint(authContext(VALID_RESULT));
  const response = await serve(mcpRequest());

  expect(response.status).toBe(401);
  const challenge = response.headers.get("www-authenticate") ?? "";
  expect(challenge).toContain('resource_metadata="http://localhost:4001/.well-known/oauth-protected-resource/mcp"');
});

test("requests with an invalid key get a 401 invalid_token challenge", async () => {
  const serve = mcpEndpoint(authContext(emptyResult("Invalid API key")));
  const response = await serve(mcpRequest({ authorization: "Bearer bad-key" }));

  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate") ?? "").toContain('error="invalid_token"');
});

test("a valid key reaches the MCP transport", async () => {
  const serve = mcpEndpoint(authContext(VALID_RESULT));
  const response = await serve(mcpRequest({ authorization: "Bearer opendum-key" }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: {} });
});

test("an authenticated client can initialize and list the native MCP tools", async () => {
  const serve = mcpEndpoint(authContext(VALID_RESULT));
  const initialize = await serve(
    new Request("http://localhost:4001/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer opendum-key" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25" },
      }),
    })
  );
  expect(initialize.status).toBe(200);
  expect(await initialize.json()).toMatchObject({
    jsonrpc: "2.0",
    id: 1,
    result: { protocolVersion: "2025-11-25", serverInfo: { name: "opendum-mcp" } },
  });

  const list = await serve(
    new Request("http://localhost:4001/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer opendum-key" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
    })
  );
  expect(list.status).toBe(200);
  const payload = (await list.json()) as {
    result?: { tools?: Array<{ name: string; inputSchema?: { properties?: Record<string, unknown> } }> };
  };
  const chat = payload.result?.tools?.find((tool) => tool.name === "chat_create");
  expect(chat?.inputSchema?.properties).toHaveProperty("body");
});

test("key store failures surface as server errors", async () => {
  const serve = mcpEndpoint(authContext(new Error("database unreachable")));
  const response = await serve(mcpRequest({ authorization: "Bearer opendum-key" }));

  expect(response.status).toBe(500);
});
