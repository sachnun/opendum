import { describe, expect, it } from "bun:test";
import { Effect } from "effect";
import type { Registry } from "@opendum/models/runtime";
import type { UpstreamTransport } from "@opendum/providers/http";
import type { ProviderAccount } from "@opendum/providers/types";
import { FreePiProvider } from "@opendum/providers/upstreams/freepi/index";
import { API_BASE_URL, AUTH_BASE_URL } from "@opendum/providers/auth/freepi/constants";

const account = { id: "acc-1" } as unknown as ProviderAccount;

type Captured = { url: string; init?: RequestInit };

function provider(response: { status?: number; body: string }, captured?: Captured[]): FreePiProvider {
  const direct = async (url: string, init?: RequestInit): Promise<Response> => {
    captured?.push({ url, init });
    return new Response(response.body, { status: response.status ?? 200 });
  };
  const transport: UpstreamTransport = { direct, egress: null, egressReady: () => false };
  const registry = { upstream: (name: string) => name } as unknown as Registry;
  return new FreePiProvider({ registry, transport });
}

describe("FreePiProvider.refreshCredentials", () => {
  it("validates the token against the me endpoint and keeps it", async () => {
    const captured: Captured[] = [];
    const result = await Effect.runPromise(
      provider({ body: "{}" }, captured).refreshCredentials("token-1", account)
    );
    const first = captured[0];
    expect(first?.url).toBe(`${AUTH_BASE_URL}/me`);
    expect(first?.init?.method).toBe("GET");
    const headers = (first?.init?.headers ?? {}) as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(result.accessToken).toBe("token-1");
    expect(result.refreshToken).toBe("token-1");
    expect(result.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("fails with the provider label when the token is rejected", async () => {
    const result = await Effect.runPromise(
      provider({ status: 401, body: "unauthorized" })
        .refreshCredentials("token-1", account)
        .pipe(
          Effect.map(() => null),
          Effect.catch((cause) => Effect.succeed(cause))
        )
    );
    expect(result?.provider).toBe("freepi");
    expect(result?.message).toContain("401");
  });
});

describe("FreePiProvider.makeRequest", () => {
  it("posts the filtered payload with the FreePi client headers", async () => {
    const captured: Captured[] = [];
    const response = await Effect.runPromise(
      provider({ body: "{}" }, captured).makeRequest({
        account,
        credentials: "token-1",
        body: {
          model: "freepi/particle",
          messages: [{ role: "user", content: "hi" }],
          temperature: 0.2,
          unsupported: true,
        },
        stream: true,
      })
    );

    expect(response.status).toBe(200);
    expect(captured[0]?.url).toBe(`${API_BASE_URL}/chat/completions`);
    const headers = captured[0]?.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer token-1");
    expect(headers["x-client-version"]).toBe("0.6.28");
    expect(headers["x-session-id"]).toBeTruthy();

    const payload = JSON.parse(String(captured[0]?.init?.body)) as Record<string, unknown>;
    expect(payload.model).toBe("particle");
    expect(payload.stream).toBe(true);
    expect(payload.temperature).toBe(0.2);
    expect("unsupported" in payload).toBe(false);
  });
});
