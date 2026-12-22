import { createError } from "@hyper/core";
import type { Effect } from "effect";
import { z } from "zod";
import type { ModelIdentity } from "@opendum/api/handlers/model-listing";
import type { McpContext } from "@opendum/api/mcp/types";
import { raise } from "@opendum/platform/raise";
import { runOutcome } from "@opendum/api/mcp/run";

export type ToolEnv = {
  context: McpContext;
  identity: ModelIdentity;
  authHeader: string;
};

export type ToolConfig<S extends z.ZodType | undefined = undefined> = {
  title?: string;
  description: string;
  inputSchema?: S;
};

export type ToolArgs<S extends z.ZodType | undefined> = S extends z.ZodType ? z.infer<S> : Record<string, never>;

export type ToolHandler<S extends z.ZodType | undefined = undefined> = (
  args: ToolArgs<S>
) => unknown;

export interface ToolRegistrar {
  registerTool<S extends z.ZodType | undefined = undefined>(
    name: string,
    config: ToolConfig<S>,
    handler: ToolHandler<S>
  ): void;
}

export type RegisteredTool = {
  name: string;
  title?: string;
  description: string;
  inputSchema?: z.ZodType;
  handler: (args: unknown) => unknown;
};

export class ToolRegistry implements ToolRegistrar {
  readonly tools: RegisteredTool[] = [];

  registerTool<S extends z.ZodType | undefined = undefined>(
    name: string,
    config: ToolConfig<S>,
    handler: ToolHandler<S>
  ): void {
    this.tools.push({
      name,
      title: config.title,
      description: config.description,
      inputSchema: config.inputSchema,
      handler: handler as unknown as RegisteredTool["handler"],
    });
  }
}

export const JSON_RECORD = z.record(z.string(), z.unknown());

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function needsUser(env: ToolEnv): { userId: string } {
  if (!env.identity.userId) {
    raise(
      createError({
        status: 401,
        message: "No authenticated user for this MCP connection. Use a valid opendum API key.",
      })
    );
  }
  return { userId: env.identity.userId };
}

export async function call<A>(action: string, effect: Effect.Effect<A, unknown>): Promise<A> {
  const outcome = await runOutcome(effect, action);
  if (!outcome.ok) raise(createError({ status: 500, message: outcome.message }));
  return outcome.value;
}

export function describeToolUse(use: string, risk: string, note?: string): string {
  return `${use}\n${note ? `Note: ${note}\n` : ""}Risk: ${risk}.`;
}
