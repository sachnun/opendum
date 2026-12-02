import { Effect } from "effect";
import {
  sseCompletion,
  buildPayload,
  sseJson,
} from "@opendum/providers/transform/responses";
import {
  messagesStream,
  payloadFor,
} from "@opendum/providers/transform/anthropic";
import { Value, Responses } from "@opendum/providers/helpers";
import { ModelConfig } from "@opendum/providers/model-config";
import { OPENCODE_SYSTEM_PROMPT } from "./system-prompt";
import { StaticProvider, type ProviderOptions } from "@opendum/providers/provider";
import {
  EgressPoster,
  FallbackPoster,
  JSONPoster,
  RequestFailure,
  type FetchLike,
  type Logger,
  type ProviderTransportFailure,
} from "@opendum/providers/http";
import type { FallbackState } from "@opendum/providers/fallback";
import type { ProviderFailure, ProviderRequest } from "@opendum/providers/types";

const CHAT_ENDPOINT = "https://opencode.ai/inference/v1/chat/completions";
const RESPONSES_ENDPOINT = "https://opencode.ai/inference/v1/responses";
const MESSAGES_ENDPOINT = "https://opencode.ai/inference/v1/messages";
const FALLBACK_CHAT_ENDPOINT = "https://unroxy.koyeb.app/opencode.ai/inference/v1/chat/completions";
const FALLBACK_RESPONSES_ENDPOINT = "https://unroxy.koyeb.app/opencode.ai/inference/v1/responses";
const FALLBACK_MESSAGES_ENDPOINT = "https://unroxy.koyeb.app/opencode.ai/inference/v1/messages";
const PUBLIC_API_KEY = "public";
const CLIENT = "cli";
const USER_AGENT = "opencode/1.19.6";
const ID_ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const REQUIRED_TOOL_NAME = "read";
const SYSTEM_PROMPT_MARKER = "You are an AI agent running in OpenCode";

const READ_TOOL: Json = {
  type: "function",
  function: {
    name: "read",
    description:
      "Read the contents of a file or directory. Supports text files, images, and PDFs. Each text line is prefixed by its 1-based line number as <line>: <content>. The prefix is for reference and is not part of the file content. Directory entries are returned one per line. Use offset and limit to read large files or directories in sections. Prefer one larger read over many small slices, and use grep to find specific content in large files.",
    parameters: {
      type: "object",
      properties: {
        path: { type: "string", description: "File or directory to read" },
        offset: { type: "integer", description: "The line or directory entry to start reading from (1-based)" },
        limit: {
          type: "integer",
          minimum: 0,
          description: "The maximum number of lines or directory entries to read (defaults to and capped at 2000)",
        },
      },
      required: ["path"],
      additionalProperties: false,
    },
    strict: false,
  },
};

export const SUPPORTED_OPENCODE = new Set([
  "model", "messages", "temperature", "top_p", "max_tokens", "max_completion_tokens", "stream",
  "stream_options", "tools", "tool_choice", "parallel_tool_calls", "presence_penalty",
  "frequency_penalty", "n", "stop", "seed", "response_format", "reasoning", "reasoning_effort",
  "prompt_cache_key",
]);

type Json = Record<string, unknown>;

const idState = { lastMillis: 0, counter: 0 };

function descendingId(prefix: string): string {
  const now = Date.now();
  idState.counter = idState.lastMillis === now ? idState.counter + 1 : 1;
  idState.lastMillis = now;
  const current = BigInt(now) * 0x1000n + BigInt(idState.counter);
  const value = ~current & 0xffffffffffffn;
  let time = "";
  for (let index = 0; index < 6; index += 1) {
    time += Number((value >> BigInt(40 - 8 * index)) & 0xffn).toString(16).padStart(2, "0");
  }
  const random = crypto.getRandomValues(new Uint8Array(14));
  let out = time;
  for (const byte of random) out += ID_ALPHABET[byte % ID_ALPHABET.length];
  return `${prefix}_${out}`;
}

const sessionIds = new Map<string, string>();
const SESSION_CACHE_LIMIT = 4096;

function sessionId(seed: string): string {
  const existing = sessionIds.get(seed);
  if (existing) return existing;
  const id = descendingId("ses");
  if (sessionIds.size >= SESSION_CACHE_LIMIT) {
    const oldest = sessionIds.keys().next().value;
    if (oldest !== undefined) sessionIds.delete(oldest);
  }
  sessionIds.set(seed, id);
  return id;
}

function opencodeHeaders(body: Json): Record<string, string> {
  const session = sessionId(Value.string(body._sessionId));
  let project = Value.string(body._projectId);
  if (!project) project = "global";
  return {
    "User-Agent": USER_AGENT,
    "X-Opencode-Project": project,
    "X-Opencode-Session": session,
    "X-Opencode-Session-Id": session,
    "X-Opencode-Client": CLIENT,
  };
}

function isTool(raw: unknown): raw is Json {
  return raw !== null && typeof raw === "object" && !Array.isArray(raw);
}

function toolName(raw: unknown): string {
  if (!isTool(raw)) return "";
  const fn = isTool(raw.function) ? raw.function : {};
  return Value.string(fn.name) || Value.string(raw.name);
}

function toolDescription(raw: unknown): string {
  if (!isTool(raw)) return "";
  const fn = isTool(raw.function) ? raw.function : {};
  return Value.string(fn.description) || Value.string(raw.description);
}

function toolSchema(raw: unknown): Json | null {
  if (!isTool(raw)) return null;
  const fn = isTool(raw.function) ? raw.function : {};
  for (const candidate of [fn.parameters, raw.parameters, raw.input_schema, raw.inputSchema]) {
    if (isTool(candidate)) return candidate;
  }
  return null;
}

function toolParameters(raw: unknown): Json {
  const schema = toolSchema(raw);
  if (!schema) return { type: "object", properties: {} };
  if (!isTool(schema.properties) || Object.keys(schema.properties).length === 0) {
    return { type: "object", properties: {} };
  }
  return schema;
}

function canonicalTool(raw: unknown): Json {
  const fn: Json = { name: toolName(raw), parameters: toolParameters(raw) };
  const description = toolDescription(raw);
  if (description) fn.description = description;
  return { type: "function", function: fn };
}

function sanitizeTools(raw: unknown): Json[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Json[] = [];
  for (const entry of raw) {
    const name = toolName(entry);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(canonicalTool(entry));
  }
  return out;
}

function fingerprintTools(body: Json): void {
  const tools = sanitizeTools(body.tools).filter((tool) => toolName(tool) !== REQUIRED_TOOL_NAME);
  tools.unshift(READ_TOOL);
  body.tools = tools;
}

function injectSystemPrompt(body: Json): void {
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const present = messages.some(
    (message) =>
      isTool(message) &&
      Value.string((message as Json).role) === "system" &&
      Value.string((message as Json).content).includes(SYSTEM_PROMPT_MARKER),
  );
  if (present) return;
  body.messages = [{ role: "system", content: OPENCODE_SYSTEM_PROMPT }, ...messages];
}

function responsesTools(body: Json): void {
  const tools = sanitizeTools(body.tools).filter((tool) => toolName(tool) !== REQUIRED_TOOL_NAME);
  const flat = tools.map((tool) => {
    const entry: Json = { type: "function", name: toolName(tool), parameters: (tool.function as Json).parameters };
    const description = toolDescription(tool);
    if (description) entry.description = description;
    return entry;
  });
  const read = READ_TOOL.function as Json;
  flat.unshift({
    type: "function",
    name: Value.string(read.name),
    description: Value.string(read.description),
    parameters: read.parameters,
  });
  body.tools = flat;
}

export type OpencodeOptions = ProviderOptions & {
  fallback: FallbackState | null;
  logger?: Logger;
};

export class OpencodeProvider extends StaticProvider {
  readonly name = "opencode";
  protected readonly authlessMode = true;
  private readonly fallback: FallbackState | null;
  private readonly logger: Logger | undefined;

  constructor(options: OpencodeOptions) {
    super(options);
    this.fallback = options.fallback;
    this.logger = options.logger;
  }

  makeRequest(request: ProviderRequest): Effect.Effect<Response, ProviderFailure> {
    const body = request.body;
    let model = Value.string(body.model);
    if (model.startsWith("opencode/")) model = model.slice("opencode/".length);
    const modelName = this.registry.upstream(model, "opencode");
    const headers = opencodeHeaders(body);
    body.stream = true;
    injectSystemPrompt(body);
    if (this.requiresResponsesAPI(model)) responsesTools(body);
    else fingerprintTools(body);
    const direct = this.transport.direct;

    if (this.requiresResponsesAPI(model)) {
      return Effect.gen({ self: this }, function* () {
        const payload = yield* Effect.tryPromise({
          try: () => buildPayload(body, modelName, true, direct),
          catch: (cause) => RequestFailure.transport("opencode", cause),
        });
        const resp = yield* this.post(
          RESPONSES_ENDPOINT,
          FALLBACK_RESPONSES_ENDPOINT,
          payload,
          true,
          headers,
          request.onResponseStart
        );
        if (resp.status < 200 || resp.status >= 300) return resp;
        if (Array.isArray(body._responsesInput)) {
          if (request.stream) return resp;
          if (!resp.body) return resp;
          const data = yield* Effect.promise(() => sseJson(resp.body as ReadableStream<Uint8Array>));
          return Responses.json(200, data);
        }
        if (!resp.body) return resp;
        if (request.stream) return Responses.sse(messagesStream(resp.body, modelName));
        const data = yield* Effect.promise(() =>
          sseCompletion(messagesStream(resp.body as ReadableStream<Uint8Array>, modelName), modelName)
        );
        return Responses.json(200, data);
      });
    }

    if (this.requiresMessagesAPI(model)) {
      return Effect.gen({ self: this }, function* () {
        const payload = yield* Effect.tryPromise({
          try: () => payloadFor(body, modelName, true, direct),
          catch: (cause) => RequestFailure.transport("opencode", cause),
        });
        const resp = yield* this.post(
          MESSAGES_ENDPOINT,
          FALLBACK_MESSAGES_ENDPOINT,
          payload,
          true,
          headers,
          request.onResponseStart
        );
        if (resp.status < 200 || resp.status >= 300) return resp;
        if (!resp.body) return resp;
        if (request.stream) return Responses.sse(messagesStream(resp.body, modelName));
        const data = yield* Effect.promise(() =>
          sseCompletion(
            messagesStream(resp.body as ReadableStream<Uint8Array>, modelName),
            modelName
          )
        );
        return Responses.json(200, data);
      });
    }

    const payload: Json = {};
    for (const [key, value] of Object.entries(body)) {
      if (SUPPORTED_OPENCODE.has(key) && value !== undefined && value !== null) payload[key] = value;
    }
    payload.model = modelName;
    payload.stream = true;
    return Effect.gen({ self: this }, function* () {
      const resp = yield* this.post(
        CHAT_ENDPOINT,
        FALLBACK_CHAT_ENDPOINT,
        payload,
        true,
        headers,
        request.onResponseStart
      );
      if (resp.status < 200 || resp.status >= 300) return resp;
      if (request.stream) return resp;
      if (!resp.body) return resp;
      const data = yield* Effect.promise(() => sseCompletion(resp.body as ReadableStream<Uint8Array>, modelName));
      return Responses.json(200, data);
    });
  }

  responsesNative(model: string): boolean {
    return this.requiresResponsesAPI(model.startsWith("opencode/") ? model.slice("opencode/".length) : model);
  }

  private requiresResponsesAPI(model: string): boolean {
    return new ModelConfig(this.registry, model, "opencode").bool("responses_api");
  }

  private requiresMessagesAPI(model: string): boolean {
    return new ModelConfig(this.registry, model, "opencode").bool("messages_api");
  }

  private post(
    primary: string,
    fallback: string,
    payload: unknown,
    stream: boolean,
    headers: Record<string, string>,
    onStart?: () => void
  ): Effect.Effect<Response, ProviderFailure> {
    const execute = (fetchFn: FetchLike, target: string): Effect.Effect<Response, ProviderTransportFailure> =>
      JSONPoster.withAuth({
        provider: "opencode",
        fetchFn,
        url: target,
        bearer: PUBLIC_API_KEY,
        payload,
        stream,
        headers,
        onStart,
      });
    if (this.transport.egressReady()) {
      return new EgressPoster({
        transport: this.transport,
        state: this.fallback,
        provider: "opencode",
        primary,
        execute,
        logger: this.logger,
        retry: { limited: 5 },
      }).send();
    }
    return new FallbackPoster(this.fallback).send({
      provider: "opencode",
      fetchFn: this.transport.direct,
      state: this.fallback,
      primary,
      fallback,
      execute,
    });
  }
}
