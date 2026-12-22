import { AsyncLocalStorage } from "node:async_hooks";
import { Hyper, type HandlerReturn, type MCPManifest, type MCPTool, type RouteMeta } from "@hyper/core";
import { mcpServer, type McpServer } from "@hyper/mcp";
import { z } from "zod";
import type { ModelIdentity } from "@opendum/api/handlers/model-listing";
import type { McpContext, McpRequestAuth } from "@opendum/api/mcp/types";
import { registerTools } from "@opendum/api/mcp/tools/index";
import { ToolRegistry, type ToolEnv } from "@opendum/api/mcp/tools/shared";

const SERVER_NAME = "opendum-mcp";
const SERVER_VERSION = "0.2.0";

const EMPTY_IDENTITY: ModelIdentity = {
  userId: "",
  accessMode: "all",
  accessList: [],
  roamingEnabled: false,
};

const authStorage = new AsyncLocalStorage<McpRequestAuth>();

export function runWithMcpAuth<T>(auth: McpRequestAuth, fn: () => Promise<T>): Promise<T> {
  return authStorage.run(auth, fn);
}

function requestEnv(context: McpContext): ToolEnv {
  return {
    context,
    get identity() {
      return authStorage.getStore()?.identity ?? EMPTY_IDENTITY;
    },
    get authHeader() {
      return authStorage.getStore()?.authHeader ?? "";
    },
  };
}

function toolPath(name: string): string {
  return `/tools/${name}`;
}

function jsonSchemaOf(schema: z.ZodType | undefined): Record<string, unknown> | undefined {
  if (!schema) return undefined;
  const converted = z.toJSONSchema(schema) as Record<string, unknown>;
  delete converted.$schema;
  return converted;
}

function manifestFor(registry: ToolRegistry): MCPManifest {
  const tools = registry.tools.map((tool): MCPTool => {
    const body = jsonSchemaOf(tool.inputSchema);
    const inputSchema = {
      type: "object" as const,
      properties: body ? { body } : {},
      ...(body ? { required: ["body"] } : {}),
    };
    return {
      name: tool.name,
      description: tool.description,
      method: "POST",
      path: toolPath(tool.name),
      inputSchema,
    };
  });
  return { version: "1.0", tools };
}

export function createMcpServer(context: McpContext): McpServer {
  const registry = new ToolRegistry();
  registerTools(registry, requestEnv(context));
  const app = new Hyper({ name: SERVER_NAME });
  for (const tool of registry.tools) {
    const meta: RouteMeta = { name: tool.name, mcp: { description: tool.description } };
    const path = toolPath(tool.name);
    if (tool.inputSchema) {
      app.post(path, { body: tool.inputSchema, meta }, async ({ body }) => {
        return (await tool.handler(body)) as HandlerReturn;
      });
    } else {
      app.post(path, { meta }, async ({ body }) => {
        return (await tool.handler(body ?? {})) as HandlerReturn;
      });
    }
  }
  return mcpServer(app.build(), {
    manifest: manifestFor(registry),
    info: { name: SERVER_NAME, version: SERVER_VERSION },
  });
}
