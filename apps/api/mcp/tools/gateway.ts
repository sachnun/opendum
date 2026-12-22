import { randomUUID } from "node:crypto";
import { Effect } from "effect";
import { z } from "zod";
import { Chat } from "@opendum/api/proxy/endpoints";
import { listVisibleModels } from "@opendum/api/handlers/model-listing";
import { parseJsonObject, runOutcome } from "@opendum/api/mcp/run";
import { createError } from "@hyper/core";
import { raise } from "@opendum/platform/raise";
import { JSON_RECORD, isRecord, type ToolEnv, type ToolRegistrar } from "@opendum/api/mcp/tools/shared";

const DEFAULT_MODEL_LIMIT = 50;
const MAX_MODEL_LIMIT = 200;

const CHAT_MESSAGE = z.object({
  role: z.enum(["system", "user", "assistant", "tool"]),
  content: z.union([z.string(), z.array(JSON_RECORD)]),
  name: z.string().optional(),
  tool_call_id: z.string().optional(),
  tool_calls: z.array(JSON_RECORD).optional(),
});

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function errorMessageOf(payload: Record<string, unknown>): string {
  const error = payload.error;
  if (isRecord(error) && typeof error.message === "string" && error.message) return error.message;
  return "unknown error";
}

async function chatResult(response: Response): Promise<Record<string, unknown>> {
  const payload = parseJsonObject(await response.text());
  if (!response.ok) {
    raise(
      createError({
        status: 500,
        message: `opendum chat request failed with status ${response.status}: ${errorMessageOf(payload)}`,
      })
    );
  }
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
  const message = isRecord(choice) && isRecord(choice.message) ? choice.message : {};
  return {
    id: stringOrNull(payload.id),
    model: stringOrNull(payload.model),
    usage: isRecord(payload.usage) ? payload.usage : null,
    message,
  };
}

type ChatArgs = {
  model: string;
  messages: Array<z.infer<typeof CHAT_MESSAGE>>;
  system?: string;
  temperature?: number;
  max_tokens?: number;
  tools?: Array<Record<string, unknown>>;
  tool_choice?: string | Record<string, unknown>;
  params?: Record<string, unknown>;
};

async function chatTool(env: ToolEnv, args: ChatArgs): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = { ...args.params };
  payload.model = args.model;
  payload.messages = args.system ? [{ role: "system", content: args.system }, ...args.messages] : [...args.messages];
  payload.stream = false;
  if (args.temperature !== undefined) payload.temperature = args.temperature;
  if (args.max_tokens !== undefined) payload.max_tokens = args.max_tokens;
  if (args.tools !== undefined) payload.tools = args.tools;
  if (args.tool_choice !== undefined) payload.tool_choice = args.tool_choice;

  const outcome = await runOutcome(
    Effect.flatMap(
      Effect.tryPromise({
        try: () => env.context.service.handle(new Chat(), payload, env.authHeader, randomUUID()),
        catch: (cause) => cause,
      }),
      (response) => Effect.promise(() => chatResult(response))
    ),
    "run chat completion"
  );
  if (!outcome.ok) raise(createError({ status: 500, message: outcome.message }));
  return outcome.value;
}

export function registerGatewayTools(server: ToolRegistrar, env: ToolEnv): void {
  server.registerTool(
    "gateway_health_read",
    {
      title: "Gateway health",
      description:
        "Read gateway health. Checks whether the opendum gateway is serving requests.\n\nUse when: check whether opendum is reachable.\nRisk: read. HTTP: GET /health.",
    },
    async () => ({ ok: true })
  );

  server.registerTool(
    "models_list",
    {
      title: "List models",
      description:
        "List LLM models available to the connected opendum key, already filtered by the key's access policy and account availability.\n\nUse when: discover which model ids the key can call; pick a model for chat_create.\nRisk: read. HTTP: GET /v1/models.",
      inputSchema: z.object({
        query: z.string().optional().describe("Substring filter on the model id"),
        limit: z.number().int().min(1).max(MAX_MODEL_LIMIT).optional(),
      }),
    },
    async ({ query, limit }) => {
      const outcome = await runOutcome(listVisibleModels(env.context, env.identity), "list models");
      if (!outcome.ok) raise(createError({ status: 500, message: outcome.message }));
      const needle = (query ?? "").toLowerCase();
      const filtered = needle
        ? outcome.value.filter((item) => typeof item.id === "string" && item.id.toLowerCase().includes(needle))
        : outcome.value;
      const models = filtered.slice(0, limit ?? DEFAULT_MODEL_LIMIT);
      return { total: models.length, models };
    }
  );

  server.registerTool(
    "models_read",
    {
      title: "Model details",
      description:
        "Read one model: serving providers, context limit, modalities, reasoning and vision support, cost. Resolves aliases.\n\nUse when: inspect a model id from models_list before calling it.\nNote: Use model ids exactly as returned by models_list.\nRisk: read.",
      inputSchema: z.object({ model: z.string().min(1) }),
    },
    async ({ model }) => {
      const canonical = env.context.models.resolveAlias(model);
      const item = env.context.models.openAiModels().find((candidate) => candidate.id === canonical);
      if (!item) {
        raise(
          createError({
            status: 404,
            message: `Unknown model "${model}". Use models_list to see available models.`,
          })
        );
      }
      const info: Record<string, unknown> = { ...item, requested: model, id: canonical };
      const family = env.context.models.modelFamily(canonical);
      if (family) info.family = family;
      const cost = env.context.models.modelCost(canonical);
      if (cost) info.cost = cost;
      return info;
    }
  );

  server.registerTool(
    "models_cost_estimate",
    {
      title: "Estimate model cost",
      description:
        "Estimate the point cost of one model call from token counts, using the same cost table opendum charges with.\n\nUse when: compare model pricing; budget a chat_create call before spending points.\nNote: Estimates only local cost math; actual billing also applies the request pipeline.\nRisk: read.",
      inputSchema: z.object({
        model: z.string().min(1),
        inputTokens: z.number().int().min(0).optional(),
        outputTokens: z.number().int().min(0).optional(),
        cachedTokens: z.number().int().min(0).optional(),
        cacheWriteTokens: z.number().int().min(0).optional(),
      }),
    },
    async (args) => {
      const canonical = env.context.models.resolveAlias(args.model);
      const cost = env.context.models.modelCost(canonical);
      if (!cost) raise(createError({ status: 404, message: `No cost information for model "${args.model}".` }));
      const inputTokens = args.inputTokens ?? 0;
      const outputTokens = args.outputTokens ?? 0;
      const cachedTokens = args.cachedTokens ?? 0;
      const cacheWriteTokens = args.cacheWriteTokens ?? 0;
      const rawPoints =
        (inputTokens * (cost.input ?? 0) +
          outputTokens * (cost.output ?? 0) +
          cachedTokens * (cost.cacheRead ?? 0) +
          cacheWriteTokens * (cost.cacheWrite ?? 0)) /
        1_000_000;
      const estimate = {
        model: canonical,
        ratesPerMillionTokens: cost,
        inputTokens,
        outputTokens,
        cachedTokens,
        cacheWriteTokens,
        rawPoints,
        estimatedPoints: Math.max(1, Math.ceil(rawPoints)),
      };
      return estimate;
    }
  );

  server.registerTool(
    "chat_create",
    {
      title: "Chat completion",
      description:
        "Create one chat completion through opendum and get the assistant reply. Messages follow the OpenAI chat completions format.\n\nUse when: ask a model a question; run an agentic loop step. Pass tools to let the model request tool calls.\nNote: Spends points from the connected key's owner. Use models_list to pick a model first.\nRisk: write. HTTP: POST /v1/chat/completions.",
      inputSchema: z.object({
        model: z.string().min(1).describe("Model id from models_list"),
        messages: z.array(CHAT_MESSAGE).min(1),
        system: z.string().optional().describe("Prepended as a system message"),
        temperature: z.number().min(0).max(2).optional(),
        max_tokens: z.number().int().min(1).optional(),
        tools: z.array(JSON_RECORD).optional().describe("OpenAI function tool definitions"),
        tool_choice: z.union([z.string(), JSON_RECORD]).optional(),
        params: JSON_RECORD.optional().describe("Extra OpenAI-compatible request parameters"),
      }),
    },
    (args) => chatTool(env, args)
  );
}
