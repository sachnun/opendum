import { describe, expect, it } from "bun:test";
import { Effect } from "effect";
import type { Registry } from "@opendum/models/runtime";
import type { UpstreamTransport } from "@opendum/providers/http";
import type { ProviderAccount, ProviderRequest } from "@opendum/providers/types";
import { ClixadProvider } from "@opendum/providers/upstreams/clixad/index";

const account = { id: "acc-1" } as unknown as ProviderAccount;

type Captured = { url: string; init?: RequestInit };

function provider(
  response: () => Response,
  captured: Captured[] = []
): ClixadProvider {
  const direct = async (url: string, init?: RequestInit): Promise<Response> => {
    captured.push({ url, init });
    return response();
  };
  const transport: UpstreamTransport = { direct, egress: null, egressReady: () => false };
  const registry = { upstream: (name: string) => name } as unknown as Registry;
  return new ClixadProvider({ registry, transport });
}

function request(overrides: Partial<ProviderRequest> = {}): ProviderRequest {
  return {
    account,
    credentials: " token-1 ",
    body: {
      model: "clixad/deepseek-v4.1-flash",
      messages: [{ role: "user", content: "hi" }],
      temperature: 0.2,
      unsupported: true,
    },
    stream: false,
    ...overrides,
  } as unknown as ProviderRequest;
}

describe("ClixadProvider.refreshCredentials", () => {
  it("validates the token against the wallet and keeps it", async () => {
    const captured: Captured[] = [];
    const result = await Effect.runPromise(
      provider(() => new Response("{}", { status: 200 }), captured).refreshCredentials("token-1", account)
    );
    const first = captured[0];
    expect(first?.url).toBe("https://clixad.onrender.com/v1/wallet?premium=1");
    expect(first?.init?.method).toBe("GET");
    const headers = (first?.init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(headers.Accept).toBe("application/json");
    expect(headers["X-Clixad-Client"]).toBe("cli/0.0.1-beta.59");
    expect(headers["X-Clixad-Ad-Surface"]).toBe("terminal");
    expect(result.accessToken).toBe("token-1");
    expect(result.refreshToken).toBe("token-1");
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("fails with the provider label when the token is rejected", async () => {
    const failure = await Effect.runPromise(
      provider(() => new Response("unauthorized", { status: 401 }))
        .refreshCredentials("token-1", account)
        .pipe(
          Effect.map(() => null),
          Effect.catch((cause) => Effect.succeed(cause))
        )
    );
    expect(failure?.provider).toBe("clixad");
    expect(failure?.status).toBe(401);
    expect(failure?.message).toContain("401");
  });
});

describe("ClixadProvider.makeRequest", () => {
  it("posts the filtered payload with the terminal ad surface headers", async () => {
    const captured: Captured[] = [];
    const response = await Effect.runPromise(
      provider(() => new Response("{}", { status: 200, headers: { "content-type": "application/json" } }), captured)
        .makeRequest(request({ stream: true }))
    );

    expect(response.status).toBe(200);
    expect(captured[0]?.url).toBe("https://clixad.onrender.com/v1/chat/completions");
    const headers = (captured[0]?.init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers.Accept).toBe("text/event-stream");
    expect(headers["X-Clixad-Client"]).toBe("cli/0.0.1-beta.59");
    expect(headers["X-Clixad-Ad-Surface"]).toBe("terminal");

    const payload = JSON.parse(String(captured[0]?.init?.body)) as Record<string, unknown>;
    expect(payload.model).toBe("deepseek-v4.1-flash");
    expect(payload.stream).toBe(true);
    expect(payload.temperature).toBe(0.2);
    expect("unsupported" in payload).toBe(false);
  });

  it("injects reasoning_content from reasoning_details into non-stream responses", async () => {
    const details = [
      { type: "reasoning.text", text: "think " },
      { type: "reasoning.summary", summary: "more" },
      { type: "reasoning.text", text: "" },
    ];
    const original = {
      choices: [
        {
          message: {
            role: "assistant",
            content: "answer",
            reasoning_details: details,
          },
        },
        {
          message: {
            content: "kept",
            reasoning_content: "already visible",
            reasoning_details: [{ type: "reasoning.text", text: "hidden" }],
          },
        },
        {
          delta: {
            content: "chunk",
            reasoning_details: [{ type: "reasoning.text", text: "delta " }],
          },
        },
      ],
    };
    const response = await Effect.runPromise(
      provider(
        () =>
          new Response(JSON.stringify(original), {
            status: 200,
            headers: { "content-type": "application/json", "content-length": "999" },
          })
      ).makeRequest(request())
    );
    const payload = (await response.json()) as typeof original & { choices: Array<Record<string, unknown>> };
    const first = payload.choices[0]?.message as Record<string, unknown>;
    expect(first.reasoning_content).toBe("think more");
    expect(first.reasoning_details).toEqual(details);
    const second = payload.choices[1]?.message as Record<string, unknown>;
    expect(second.reasoning_content).toBe("already visible");
    const third = payload.choices[2]?.delta as Record<string, unknown>;
    expect(third.reasoning_content).toBe("delta ");
    expect(response.headers.get("content-length")).toBeNull();
  });

  it("leaves error responses untouched", async () => {
    const body = JSON.stringify({
      choices: [{ message: { reasoning_details: [{ type: "reasoning.text", text: "hidden" }] } }],
    });
    const response = await Effect.runPromise(
      provider(
        () => new Response(body, { status: 500, headers: { "content-type": "application/json" } })
      ).makeRequest(request())
    );
    expect(response.status).toBe(500);
    expect(await response.text()).toBe(body);
  });

  it("injects reasoning_content in streamed chunks split across byte boundaries", async () => {
    const events = [
      'data: {"choices":[{"delta":{"reasoning_details":[{"type":"reasoning.text","text":"step é"}]}}]}\n',
      "\n",
      ": keepalive\n",
      'data: {"choices":[{"delta":{"content":"hi"}}]}\n',
      "data: [DONE]\n",
    ];
    const bytes = new TextEncoder().encode(events.join(""));
    const chunks: Uint8Array[] = [];
    for (let index = 0; index < bytes.length; index += 7) {
      chunks.push(bytes.slice(index, index + 7));
    }
    let cancels = 0;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
      cancel() {
        cancels += 1;
      },
    });
    const response = await Effect.runPromise(
      provider(
        () =>
          new Response(stream, {
            status: 200,
            headers: { "content-type": "text/event-stream; charset=utf-8" },
          })
      ).makeRequest(request({ stream: true }))
    );

    const text = await response.text();
    expect(cancels).toBe(0);
    const lines = text.split("\n");
    expect(lines[0]).toStartWith("data: ");
    const first = JSON.parse((lines[0] ?? "").slice("data: ".length)) as {
      choices: Array<{ delta: { reasoning_content?: string } }>;
    };
    expect(first.choices[0]?.delta.reasoning_content).toBe("step é");
    expect(text).toContain(": keepalive\n");
    expect(text).toContain("data: [DONE]\n");
    const second = JSON.parse((lines[3] ?? "").slice("data: ".length)) as {
      choices: Array<{ delta: { content?: string; reasoning_content?: string } }>;
    };
    expect(second.choices[0]?.delta).toEqual({ content: "hi" });
  });
});
