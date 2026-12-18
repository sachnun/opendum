import { describe, expect, it } from "bun:test";
import { Effect } from "effect";

import { freepiAuth } from "@opendum/providers/auth/freepi/client";
import { isFailed, isPending } from "@opendum/providers/auth/response";
import type { AuthRuntime } from "@opendum/providers/auth/runtime";

type Captured = { url: string; body: unknown; headers: Record<string, string> };

function runtime(handler: (url: string, body: unknown) => Response, captured: Captured[] = []): AuthRuntime {
  return {
    fetch: (url: string, init?: { body?: BodyInit | Record<string, unknown> | null; headers?: HeadersInit }) => {
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      captured.push({ url, body, headers: (init?.headers ?? {}) as Record<string, string> });
      return Effect.succeed(handler(url, body));
    },
    unavailable: (message: string) => new Error(message),
    badRequest: (message: string) => new Error(message),
    store: {} as never,
    hash: (text: string) => Bun.hash(text).toString(16),
    saveAccountId: () => Effect.void,
  } as unknown as AuthRuntime;
}

function jwt(claims: Record<string, unknown>): string {
  const part = (value: Record<string, unknown>) =>
    btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  return `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.signature`;
}

describe("freepi device flow", () => {
  it("starts a web sign-in and carries the session secret in the device code", async () => {
    const captured: Captured[] = [];
    const auth = freepiAuth(
      runtime(
        () =>
          Response.json({
            session_id: "session-1",
            poll_secret: "secret-1",
            confirm_code: "QPVE-2DPQ",
            connect_url: "https://freepi.ai/connect#t=connect-token",
            expires_in: 1800,
            interval: 2,
          }),
        captured
      )
    );

    const started = await Effect.runPromise(auth.startDeviceFlow());
    expect(captured[0]?.url).toBe("https://api.freepi.ai/auth/connect/start");
    expect(captured[0]?.body).toMatchObject({
      consent_version: "4",
      client: { cli_version: "0.6.35" },
    });
    expect(captured[0]?.headers["x-freepi-signin-exp"]).toBe("1");
    expect(started.userCode).toBe("QPVE-2DPQ");
    expect(started.verificationUrl).toBe("https://freepi.ai/connect#t=connect-token");
    expect(started.verificationUrlComplete).toBe(started.verificationUrl);
    expect(started.expiresIn).toBe(1800);
    expect(started.interval).toBe(2);

    const approved = freepiAuth(
      runtime(
        () => Response.json({ token: jwt({ email: "user@example.com", sub: "user-1" }) }),
        captured
      )
    );
    const result = await Effect.runPromise(approved.pollDeviceAuth(started.deviceCode));
    expect(captured[1]?.url).toBe("https://api.freepi.ai/auth/connect/poll");
    expect(captured[1]?.body).toMatchObject({ session_id: "session-1", poll_secret: "secret-1" });
    expect(isFailed(result)).toBe(false);
    if (!isPending(result) && !isFailed(result)) {
      expect(result.email).toBe("user@example.com");
      expect(result.accountId).toBe("user-1");
      expect(result.accessToken).toContain(".");
    }
  });

  it("treats an empty token as pending", async () => {
    const started = await Effect.runPromise(
      freepiAuth(
        runtime(() => Response.json({ session_id: "session-1", connect_url: "https://freepi.ai/connect" }))
      ).startDeviceFlow()
    );
    const result = await Effect.runPromise(
      freepiAuth(runtime(() => Response.json({ retry_after: 3 }))).pollDeviceAuth(started.deviceCode)
    );
    expect(isPending(result)).toBe(true);
    if (isPending(result)) expect(result.retryAfterSeconds).toBe(3);
  });

  it("reports an expired or denied session as a failure", async () => {
    const started = await Effect.runPromise(
      freepiAuth(
        runtime(() => Response.json({ session_id: "session-1", connect_url: "https://freepi.ai/connect" }))
      ).startDeviceFlow()
    );
    const expired = await Effect.runPromise(
      freepiAuth(runtime(() => Response.json({ code: "expired" }, { status: 410 }))).pollDeviceAuth(
        started.deviceCode
      )
    );
    expect(isFailed(expired)).toBe(true);

    const denied = await Effect.runPromise(
      freepiAuth(runtime(() => Response.json({ code: "access_denied" }, { status: 400 }))).pollDeviceAuth(
        started.deviceCode
      )
    );
    expect(isFailed(denied)).toBe(true);
    if (isFailed(denied)) expect(denied.error).toContain("denied");
  });

  it("reports a lost reply and an account ceiling as failures", async () => {
    const started = await Effect.runPromise(
      freepiAuth(
        runtime(() => Response.json({ session_id: "session-1", connect_url: "https://freepi.ai/connect" }))
      ).startDeviceFlow()
    );
    const lost = await Effect.runPromise(
      freepiAuth(runtime(() => Response.json({ code: "already_used" }, { status: 409 }))).pollDeviceAuth(
        started.deviceCode
      )
    );
    expect(isFailed(lost)).toBe(true);
    if (isFailed(lost)) expect(lost.error).toContain("reply was lost");

    const ceiling = await Effect.runPromise(
      freepiAuth(
        runtime(() => Response.json({ code: "account_ceiling", message: "Too many accounts" }, { status: 403 }))
      ).pollDeviceAuth(started.deviceCode)
    );
    expect(isFailed(ceiling)).toBe(true);
    if (isFailed(ceiling)) expect(ceiling.error).toBe("Too many accounts");
  });
});
