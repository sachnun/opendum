import { describe, expect, it } from "bun:test";
import { Effect } from "effect";

import { clixadAuth } from "@opendum/providers/auth/clixad/client";
import { isFailed, isPending } from "@opendum/providers/auth/response";
import type { AuthRuntime } from "@opendum/providers/auth/runtime";

type Captured = { url: string; body: unknown; headers: Record<string, string>; method?: string };

function runtime(handler: (url: string, body: unknown) => Response, captured: Captured[] = []): AuthRuntime {
  return {
    fetch: (url: string, init?: { body?: BodyInit | Record<string, unknown> | null; headers?: HeadersInit; method?: string }) => {
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
      captured.push({
        url,
        body,
        method: init?.method,
        headers: (init?.headers ?? {}) as Record<string, string>,
      });
      return Effect.succeed(handler(url, body));
    },
    unavailable: (message: string) => new Error(message),
    badRequest: (message: string) => new Error(message),
    store: {} as never,
    hash: (text: string) => Bun.hash(text).toString(16),
    saveAccountId: () => Effect.void,
  } as unknown as AuthRuntime;
}

function failedRuntime(message: string): AuthRuntime {
  return {
    fetch: () => Effect.fail(new Error(message) as never),
    unavailable: (value: string) => new Error(value),
    badRequest: (value: string) => new Error(value),
    store: {} as never,
    hash: (text: string) => Bun.hash(text).toString(16),
    saveAccountId: () => Effect.void,
  } as unknown as AuthRuntime;
}

describe("clixad device flow", () => {
  it("starts a device sign-in with the adapter headers and no auth", async () => {
    const captured: Captured[] = [];
    const auth = clixadAuth(
      runtime(
        () =>
          Response.json({
            session: "session-1",
            user_code: "ABCD-1234",
            verification_uri: "https://github.com/login/device",
            expires_in: 899,
            interval: 5,
          }),
        captured
      )
    );

    const started = await Effect.runPromise(auth.startDeviceFlow());
    expect(captured[0]?.url).toBe("https://clixad.onrender.com/v1/auth/device/start");
    expect(captured[0]?.method).toBe("POST");
    expect(captured[0]?.headers["X-Clixad-Client"]).toBe("cli/0.0.1-beta.59");
    expect(captured[0]?.headers["X-Clixad-Ad-Surface"]).toBe("none");
    expect(captured[0]?.headers.Authorization).toBeUndefined();
    expect(started).toEqual({
      deviceCode: "session-1",
      userCode: "ABCD-1234",
      verificationUrl: "https://github.com/login/device",
      verificationUrlComplete: "https://github.com/login/device",
      expiresIn: 899,
      interval: 5,
    });
  });

  it("polls with the session and completes with a reusable token", async () => {
    const captured: Captured[] = [];
    const started = await Effect.runPromise(
      clixadAuth(
        runtime(() =>
          Response.json({
            session: "session-1",
            user_code: "ABCD-1234",
            verification_uri: "https://github.com/login/device",
          })
        )
      ).startDeviceFlow()
    );
    const pending = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "pending", interval: 7 }), captured)).pollDeviceAuth(
        started.deviceCode
      )
    );
    expect(isPending(pending)).toBe(true);
    if (isPending(pending)) expect(pending.retryAfterSeconds).toBe(7);
    expect(captured[0]?.url).toBe("https://clixad.onrender.com/v1/auth/device/poll");
    expect(captured[0]?.body).toEqual({ session: "session-1" });
    expect(captured[0]?.headers["X-Clixad-Client"]).toBe("cli/0.0.1-beta.59");
    expect(captured[0]?.headers["X-Clixad-Ad-Surface"]).toBe("none");

    const completed = await Effect.runPromise(
      clixadAuth(
        runtime(() =>
          Response.json({
            status: "complete",
            token: "token-1",
            userId: "user-1",
            email: "user@example.com",
            login: "octocat",
            balance: 0,
            created: true,
          })
        )
      ).pollDeviceAuth(started.deviceCode)
    );
    expect(isFailed(completed)).toBe(false);
    if (!isPending(completed) && !isFailed(completed)) {
      expect(completed.accessToken).toBe("token-1");
      expect(completed.refreshToken).toBe("token-1");
      expect(completed.email).toBe("user@example.com");
      expect(completed.accountId).toBe("user-1");
      expect(completed.expiresAt.getTime()).toBeGreaterThan(Date.now());
    }
  });

  it("falls back to the github login when email is absent", async () => {
    const completed = await Effect.runPromise(
      clixadAuth(
        runtime(() =>
          Response.json({
            status: "complete",
            token: "token-1",
            userId: "user-1",
            login: "octocat",
          })
        )
      ).pollDeviceAuth("session-1")
    );
    expect(isFailed(completed)).toBe(false);
    if (!isPending(completed) && !isFailed(completed)) expect(completed.email).toBe("octocat");
  });

  it("keeps pending while the gateway is unavailable and retries network failures", async () => {
    const unavailable = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "unavailable", error: "http 503" }))).pollDeviceAuth(
        "session-1"
      )
    );
    expect(isPending(unavailable)).toBe(true);

    const outage = await Effect.runPromise(
      clixadAuth(runtime(() => new Response("upstream failed", { status: 503 }))).pollDeviceAuth("session-1")
    );
    expect(isPending(outage)).toBe(true);

    const throttled = await Effect.runPromise(
      clixadAuth(runtime(() => new Response("", { status: 429 }))).pollDeviceAuth("session-1")
    );
    expect(isPending(throttled)).toBe(true);

    const network = await Effect.runPromise(clixadAuth(failedRuntime("fetch failed")).pollDeviceAuth("session-1"));
    expect(isPending(network)).toBe(true);
  });

  it("fails on closed signups with the gateway message and waitlist", async () => {
    const result = await Effect.runPromise(
      clixadAuth(
        runtime(() =>
          Response.json(
            {
              error: "signup_closed",
              message: "Clixad is invite-only right now.",
              waitlist_url: "https://clixad.io/waitlist",
            },
            { status: 403 }
          )
        )
      ).pollDeviceAuth("session-1")
    );
    expect(isFailed(result)).toBe(true);
    if (isFailed(result)) {
      expect(result.error).toContain("Clixad is invite-only right now.");
      expect(result.error).toContain("https://clixad.io/waitlist");
    }
  });

  it("maps device poll failures to actionable messages", async () => {
    const unknown = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "error", error: "unknown_session" }))).pollDeviceAuth(
        "session-1"
      )
    );
    expect(isFailed(unknown)).toBe(true);
    if (isFailed(unknown)) expect(unknown.error).toContain("server restarted");

    const loginUnavailable = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "error", error: "login_unavailable" }))).pollDeviceAuth(
        "session-1"
      )
    );
    expect(isFailed(loginUnavailable)).toBe(true);
    if (isFailed(loginUnavailable)) expect(loginUnavailable.error).toContain("could not finish it");

    const expired = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "expired" }, { status: 410 }))).pollDeviceAuth("session-1")
    );
    expect(isFailed(expired)).toBe(true);
    if (isFailed(expired)) expect(expired.error).toContain("expired");

    const denied = await Effect.runPromise(
      clixadAuth(runtime(() => Response.json({ status: "denied" }))).pollDeviceAuth("session-1")
    );
    expect(isFailed(denied)).toBe(true);
    if (isFailed(denied)) expect(denied.error).toContain("denied");

    const badRequest = await Effect.runPromise(
      clixadAuth(runtime(() => new Response("session not found", { status: 400 }))).pollDeviceAuth("session-1")
    );
    expect(isFailed(badRequest)).toBe(true);
  });

  it("fails a start request that is rejected", async () => {
    const failure = await Effect.runPromise(
      clixadAuth(runtime(() => new Response("no github", { status: 501 })))
        .startDeviceFlow()
        .pipe(
          Effect.map(() => null),
          Effect.catch((cause) => Effect.succeed(cause))
        )
    );
    expect(failure?.message).toContain("501");
  });
});
