import { AsyncLocalStorage } from "node:async_hooks";
import { Hyper } from "@hyper/core";
import { mcpServer, type McpServer } from "@hyper/mcp";
import type { ModelIdentity } from "@opendum/api/handlers/model-listing";
import type { McpContext, McpRequestAuth } from "@opendum/api/mcp/types";
import { registerTools } from "@opendum/api/mcp/tools/index";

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

export function createMcpServer(context: McpContext): McpServer {
  const app = new Hyper({ name: SERVER_NAME }).derive(() => {
    const auth = authStorage.getStore();
    return {
      mcpIdentity: auth?.identity ?? EMPTY_IDENTITY,
      mcpAuthHeader: auth?.authHeader ?? "",
    };
  });
  registerTools(app, context);
  return mcpServer(app.build(), {
    info: { name: SERVER_NAME, version: SERVER_VERSION },
  });
}
