import { Effect, Option } from "effect";

import { OAuthClient } from "@opendum/providers/auth/client";
import type { AuthRuntime } from "@opendum/providers/auth/runtime";
import { failedResult, pendingResult, ProviderResponse } from "@opendum/providers/auth/response";
import type { OAuthResult } from "@opendum/providers/auth/result";
import { Value } from "@opendum/providers/helpers";
import {
  AD_SURFACE_HEADER,
  AD_SURFACE_NONE,
  API_BASE_URL,
  CLIENT_HEADER,
  CLIENT_HEADER_NAME,
  DEVICE_EXPIRY,
  DEVICE_POLL_PATH,
  DEVICE_START_PATH,
  POLLING_INTERVAL_SECONDS,
  tokenExpiry,
} from "@opendum/providers/auth/clixad/constants";

const DEVICE_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
  [CLIENT_HEADER_NAME]: CLIENT_HEADER,
  [AD_SURFACE_HEADER]: AD_SURFACE_NONE,
};

function positiveNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
}

function pollError(error: string, fallback: string): string {
  if (error === "unknown_session") {
    return "The server restarted while you were signing in, so this code no longer works. Sign in again.";
  }
  if (error === "login_unavailable") {
    return "GitHub approved the sign-in, but the server could not finish it. Try again in a minute.";
  }
  return error.trim() || fallback;
}

function closedError(data: Record<string, unknown>): string {
  const message = Value.trimmed(data.message);
  const waitlist = Value.trimmed(data.waitlist_url ?? data.waitlistUrl);
  if (message && waitlist && !message.includes(waitlist)) return `${message} Waitlist: ${waitlist}`;
  if (message) return message;
  if (waitlist) return `Clixad signups are currently closed. Join the waitlist at ${waitlist}.`;
  return "Clixad signups are currently closed.";
}

function parsePayload(text: string): Record<string, unknown> {
  return Value.record(Value.parseJson(text)) ?? {};
}

class ClixadClient extends OAuthClient {
  constructor(runtime: AuthRuntime) {
    super({ provider: "clixad", label: "Clixad" }, runtime);
  }
}

export function clixadAuth(runtime: AuthRuntime) {
  const response = new ProviderResponse("Clixad");
  const client = new ClixadClient(runtime);

  const startDeviceFlow = Effect.fn("clixad.initiateDeviceCodeFlow")(function* () {
    const result = yield* client.call(`${API_BASE_URL}${DEVICE_START_PATH}`, {
      method: "POST",
      headers: DEVICE_HEADERS,
      cache: "no-store",
    });
    const text = yield* response.text(result);
    if (!result.ok) {
      return yield* Effect.fail(client.fail(response.failure(result, text, "device sign-in start endpoint")));
    }

    const data = parsePayload(text);
    const session = Value.trimmed(data.session);
    const userCode = Value.trimmed(data.user_code);
    const verificationUrl = Value.trimmed(data.verification_uri);
    if (!session || !verificationUrl) {
      return yield* Effect.fail(client.fail("Clixad device sign-in response is missing required fields"));
    }
    if (!verificationUrl.startsWith("https://")) {
      return yield* Effect.fail(client.fail("Clixad device sign-in did not return an https link"));
    }

    return {
      deviceCode: session,
      userCode,
      verificationUrl,
      verificationUrlComplete: verificationUrl,
      expiresIn: positiveNumber(data.expires_in, DEVICE_EXPIRY),
      interval: positiveNumber(data.interval, POLLING_INTERVAL_SECONDS),
    };
  });

  const pollDeviceAuth = Effect.fn("clixad.pollDeviceCodeAuthorization")(function* (deviceCode: string) {
    const session = deviceCode.trim();
    if (!session) return failedResult("Clixad device code is missing. Please start the login again.");

    const called = yield* client
      .call(`${API_BASE_URL}${DEVICE_POLL_PATH}`, {
        method: "POST",
        headers: DEVICE_HEADERS,
        body: JSON.stringify({ session }),
        cache: "no-store",
      })
      .pipe(Effect.option);
    if (Option.isNone(called)) return pendingResult();

    const result = called.value;
    const text = yield* response.text(result);
    const data = parsePayload(text);
    const status = Value.trimmed(data.status);

    if ((result.status === 403 && data.error === "signup_closed") || status === "closed") {
      return failedResult(closedError(data));
    }
    if (status === "pending") {
      const interval = positiveNumber(data.interval, 0);
      return interval > 0 ? pendingResult(interval) : pendingResult();
    }
    if (status === "unavailable") return pendingResult();
    if (!result.ok && !status) {
      if (result.status >= 500 || result.status === 429) return pendingResult();
      return failedResult(response.failure(result, text, "device token polling endpoint"));
    }
    if (status === "complete") {
      const token = Value.trimmed(data.token);
      if (!token) return failedResult("Clixad sign-in completed without an access token. Please try again.");
      const email = Value.trimmed(data.email);
      const login = Value.trimmed(data.login);
      const userId = Value.trimmed(data.userId);
      return {
        accessToken: token,
        refreshToken: token,
        expiresAt: tokenExpiry(),
        email: email || login || `clixad-${runtime.hash(token).slice(0, 16)}`,
        ...(userId ? { accountId: userId } : {}),
      } satisfies OAuthResult;
    }
    if (status === "denied") return failedResult("Clixad sign-in was denied or cancelled.");
    if (status === "expired") {
      return failedResult("The Clixad sign-in session expired. Please start the login again.");
    }
    if (status === "error") {
      return failedResult(pollError(Value.trimmed(data.error), "Clixad sign-in failed. Please try again."));
    }
    if (!result.ok) {
      return failedResult(response.failure(result, text, "device token polling endpoint"));
    }
    return failedResult("Clixad sign-in returned an unexpected response. Please try again.");
  });

  return { startDeviceFlow, pollDeviceAuth };
}
