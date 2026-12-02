import { describe, expect, it } from "bun:test";
import { raise } from "@opendum/providers/errors";
import { Effect } from "effect";
import type { Registry } from "@opendum/models/runtime";
import { OpencodeProvider } from "@opendum/providers/upstreams/opencode/index";
import type { UpstreamTransport } from "@opendum/providers/http";
import type { ProviderRequest } from "@opendum/providers/types";

const SESSION_PATTERN = /^ses_[0-9a-f]{12}[0-9A-Za-z]{14}$/;

type Captured = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

function capture(model: string, body: Record<string, unknown>, streaming = true): Promise<Captured> {
  let captured: Captured | null = null;
  const direct = async (url: string, init?: RequestInit): Promise<Response> => {
    captured = {
      url,
      headers: init?.headers as Record<string, string>,
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
    };
    return new Response("data: [DONE]\n\n", {
      status: 200,
      headers: { "content-type": "text/event-stream" },
    });
  };
  const registry = {
    upstream: (name: string) => name,
    config: (_model: string, provider: string) =>
      provider === "opencode" && model.includes("responses") ? { responses_api: true } : null,
  } as unknown as Registry;
  const transport: UpstreamTransport = { direct, egress: null, egressReady: () => false };
  const provider = new OpencodeProvider({ registry, transport, fallback: null });
  const request = { body, stream: streaming } as ProviderRequest;
  return Effect.runPromise(provider.makeRequest(request) as Effect.Effect<Response, never>).then(() => {
    if (!captured) raise(new Error("no request captured"));
    return captured;
  });
}

function tool(name: string, properties: Record<string, unknown> = { x: { type: "string" } }) {
  return { type: "function", function: { name, description: "d", parameters: { type: "object", properties } } };
}

function toolNames(body: Record<string, unknown>): string[] {
  const tools = Array.isArray(body.tools) ? body.tools : [];
  return tools.map((raw) => {
    const entry = raw as { name?: string; function?: { name?: string } };
    return entry.function?.name ?? entry.name ?? "";
  });
}

describe("opencode free tier request contract", () => {
  it("streams every request and injects the read fingerprint tool when none is declared", async () => {
    const captured = await capture("big-pickle", { model: "big-pickle", messages: [{ role: "user", content: "hi" }] });
    expect(captured.body.stream).toBe(true);
    expect(toolNames(captured.body)).toContain("read");
  });

  it("adds read alongside a single unrelated tool", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [tool("bash")],
    });
    expect(toolNames(captured.body)).toEqual(["read", "bash"]);
  });

  it("repairs a read tool whose parameter object is empty", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [tool("read", {})],
    });
    const read = (captured.body.tools as Array<{ function: { parameters: { properties: unknown } } }>)[0];
    expect(Object.keys(read.function.parameters.properties as Record<string, unknown>).length).toBeGreaterThan(0);
  });

  it("leaves a valid client tool list untouched", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [tool("read"), tool("bash"), tool("glob")],
    });
    expect(toolNames(captured.body)).toEqual(["read", "bash", "glob"]);
  });

  it("sends the session header the upstream validates, in both spellings", async () => {
    const captured = await capture("big-pickle", { model: "big-pickle", messages: [{ role: "user", content: "hi" }] });
    const session = captured.headers["X-Opencode-Session"];
    expect(session).toMatch(SESSION_PATTERN);
    expect(captured.headers["X-Opencode-Session-Id"]).toBe(session);
    expect(Number.parseInt(session.slice(13, 16), 16)).toBeGreaterThanOrEqual(0xfc0);
    expect(captured.headers["X-Opencode-Request"]).toBeUndefined();
    expect(captured.headers["User-Agent"]).toBe("opencode/1.19.6");
  });

  it("derives a deterministic session from a client seed", async () => {
    const first = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      _sessionId: "conv-42",
    });
    const second = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      _sessionId: "conv-42",
    });
    const other = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      _sessionId: "conv-43",
    });
    expect(first.headers["X-Opencode-Session"]).toBe(second.headers["X-Opencode-Session"]);
    expect(first.headers["X-Opencode-Session"]).not.toBe(other.headers["X-Opencode-Session"]);
  });

  it("maps a client seed onto a generated session id instead of passing it through", async () => {
    const canonical = "ses_012345678fc0ABCDEFGHIJKLMN";
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      _sessionId: canonical,
    });
    expect(captured.headers["X-Opencode-Session"]).toMatch(SESSION_PATTERN);
    expect(captured.headers["X-Opencode-Session"]).not.toBe(canonical);
  });

  it("prepends the opencode agent system prompt when the client has none", async () => {
    const captured = await capture("big-pickle", { model: "big-pickle", messages: [{ role: "user", content: "hi" }] });
    const messages = captured.body.messages as Array<{ role: string; content: string }>;
    expect(messages[0]?.role).toBe("system");
    expect(messages[0]?.content).toContain("You are an AI agent running in OpenCode");
  });

  it("keeps the client system message after the opencode one and never duplicates the prompt", async () => {
    const messages = [
      { role: "system", content: "You are a helpful coding assistant." },
      { role: "user", content: "hi" },
    ];
    const first = await capture("big-pickle", { model: "big-pickle", messages });
    const second = await capture("big-pickle", {
      model: "big-pickle",
      messages: [
        { role: "system", content: "You are an AI agent running in OpenCode already." },
        { role: "user", content: "hi" },
      ],
    });
    const sent = first.body.messages as Array<{ role: string; content: string }>;
    expect(sent).toHaveLength(3);
    expect(sent[0]?.content).toContain("You are an AI agent running in OpenCode");
    expect(sent[1]?.content).toBe("You are a helpful coding assistant.");
    const kept = second.body.messages as Array<{ role: string; content: string }>;
    expect(kept).toHaveLength(2);
  });

  it("targets the inference surface the free tier accepts", async () => {
    const captured = await capture("big-pickle", { model: "big-pickle", messages: [{ role: "user", content: "hi" }] });
    expect(captured.url).toBe("https://opencode.ai/inference/v1/chat/completions");
  });

  it("drops tool entries the upstream rejects with a 400", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [null, {}, "read", tool("bash")],
    });
    expect(toolNames(captured.body)).toEqual(["read", "bash"]);
    const tools = captured.body.tools as Array<Record<string, unknown>>;
    for (const entry of tools) {
      expect(entry.type).toBe("function");
      expect(typeof (entry.function as Record<string, unknown>).name).toBe("string");
    }
  });

  it("collapses duplicate tool names instead of letting the upstream reject them", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [tool("read"), tool("bash"), tool("read"), tool("bash")],
    });
    expect(toolNames(captured.body)).toEqual(["read", "bash"]);
  });

  it("rewrites a flat tool into the nested shape the upstream accepts", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ type: "function", name: "bash", parameters: { type: "object", properties: { c: { type: "string" } } } }],
    });
    const tools = captured.body.tools as Array<{ function: { name: string; parameters: unknown } }>;
    expect(tools.map((entry) => entry.function.name)).toEqual(["read", "bash"]);
    expect(tools[1]?.function.parameters).toEqual({ type: "object", properties: { c: { type: "string" } } });
  });

  it("keeps a schema supplied through input_schema for non-read tools", async () => {
    const captured = await capture("big-pickle", {
      model: "big-pickle",
      messages: [{ role: "user", content: "hi" }],
      tools: [{ name: "glob", input_schema: { type: "object", properties: { p: { type: "string" } } } }],
    });
    const tools = captured.body.tools as Array<{ function: { name: string; parameters: { properties: unknown } } }>;
    expect(tools.map((entry) => entry.function.name)).toEqual(["read", "glob"]);
    expect(tools[1]?.function.parameters.properties).toEqual({ p: { type: "string" } });
  });

  it("sends the flat tool shape on the Responses surface", async () => {
    const captured = await capture("big-pickle-responses", {
      model: "big-pickle-responses",
      messages: [{ role: "user", content: "hi" }],
      tools: [tool("bash")],
    });
    expect(captured.url).toBe("https://opencode.ai/inference/v1/responses");
    const tools = captured.body.tools as Array<Record<string, unknown>>;
    expect(tools.map((entry) => entry.name)).toEqual(["read", "bash"]);
    for (const entry of tools) {
      expect(entry.function).toBeUndefined();
      expect(entry.type).toBe("function");
    }
  });
});
