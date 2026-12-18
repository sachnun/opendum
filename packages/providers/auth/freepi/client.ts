import { Effect, Result } from "effect";

import { OAuthClient } from "@opendum/providers/auth/client";
import type { AuthRuntime } from "@opendum/providers/auth/runtime";
import { failedResult, pendingResult, ProviderResponse } from "@opendum/providers/auth/response";
import type { OAuthResult } from "@opendum/providers/auth/result";
import { Value } from "@opendum/providers/helpers";
import {
  AUTH_BASE_URL,
  CLIENT_VERSION,
  CONNECT_POLL_PATH,
  CONNECT_START_PATH,
  CONSENT_VERSION,
  DEVICE_EXPIRY,
  POLLING_INTERVAL_SECONDS,
  type TokenClaims,
  tokenClaims,
  tokenExpiry,
} from "@opendum/providers/auth/freepi/constants";

interface ConnectResponse {
  session_id?: string;
  poll_secret?: string;
  confirm_code?: string;
  connect_url?: string;
  expires_in?: number;
  interval?: number;
}

interface PollResponse {
  token?: string;
  status?: string;
  retry_after?: number;
  code?: string;
  message?: string;
}

interface DeviceState {
  sessionId: string;
  pollSecret?: string;
}

const JSON_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json",
};

const SIGNIN_HEADERS = {
  ...JSON_HEADERS,
  "x-freepi-signin-exp": "1",
};

function encodeState(state: DeviceState): string {
  return btoa(JSON.stringify(state)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeState(value: string): DeviceState | null {
  const decoded = Result.try({
    try: () => {
      const normalized = value.trim().replace(/-/g, "+").replace(/_/g, "/");
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
      return JSON.parse(atob(padded)) as unknown;
    },
    catch: () => null,
  });
  if (Result.isFailure(decoded)) return null;
  const parsed = decoded.success;
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const state = parsed as Partial<DeviceState>;
  if (typeof state.sessionId !== "string" || !state.sessionId.trim()) return null;
  return {
    sessionId: state.sessionId.trim(),
    ...(typeof state.pollSecret === "string" && state.pollSecret.trim() ? { pollSecret: state.pollSecret.trim() } : {}),
  };
}

function parseJson(text: string): Record<string, unknown> {
  return Value.record(Value.parseJson(text)) ?? {};
}

function claimText(claims: TokenClaims | null, keys: ReadonlyArray<keyof TokenClaims>): string {
  if (!claims) return "";
  for (const key of keys) {
    const value = claims[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function clientInfo(): Record<string, string> {
  return {
    os: typeof process === "undefined" ? "web" : process.platform,
    cli_version: CLIENT_VERSION,
  };
}

function deviceReport(): Record<string, string> {
  const resolved = Result.try({
    try: () => Intl.DateTimeFormat().resolvedOptions(),
    catch: () => null,
  });
  if (Result.isFailure(resolved)) return {};
  const { timeZone, locale } = resolved.success;
  return {
    ...(timeZone ? { timezone: timeZone } : {}),
    ...(locale ? { locale } : {}),
  };
}

class FreePiClient extends OAuthClient {
  constructor(runtime: AuthRuntime) {
    super({ provider: "freepi", label: "FreePi" }, runtime);
  }
}

export function freepiAuth(runtime: AuthRuntime) {
  const response = new ProviderResponse("FreePi");
  const client = new FreePiClient(runtime);

  const startDeviceFlow = Effect.fn("freepi.initiateDeviceCodeFlow")(function* () {
    const result = yield* client.call(`${AUTH_BASE_URL}${CONNECT_START_PATH}`, {
      method: "POST",
      headers: SIGNIN_HEADERS,
      body: JSON.stringify({ consent_version: CONSENT_VERSION, client: clientInfo() }),
      cache: "no-store",
    });
    if (!result.ok) {
      const body = yield* response.text(result);
      return yield* Effect.fail(client.fail(response.failure(result, body, "web sign-in start endpoint")));
    }

    const data = yield* response.jsonOr<ConnectResponse>(result, {});
    const sessionId = data.session_id?.trim() ?? "";
    const verificationUrl = data.connect_url?.trim() ?? "";
    if (!sessionId || !verificationUrl) {
      return yield* Effect.fail(client.fail("FreePi sign-in start response is missing required fields"));
    }
    if (!verificationUrl.startsWith("https://")) {
      return yield* Effect.fail(client.fail("FreePi sign-in did not return an https link"));
    }

    const state: DeviceState = {
      sessionId,
      ...(data.poll_secret?.trim() ? { pollSecret: data.poll_secret.trim() } : {}),
    };

    return {
      deviceCode: encodeState(state),
      userCode: data.confirm_code?.trim() ?? "",
      verificationUrl,
      verificationUrlComplete: verificationUrl,
      expiresIn: data.expires_in && data.expires_in > 0 ? data.expires_in : DEVICE_EXPIRY,
      interval: data.interval && data.interval > 0 ? data.interval : POLLING_INTERVAL_SECONDS,
    };
  });

  const pollDeviceAuth = Effect.fn("freepi.pollDeviceCodeAuthorization")(function* (deviceCode: string) {
    const state = decodeState(deviceCode);
    if (!state) return failedResult("FreePi device code is missing or invalid. Please start the login again.");

    const result = yield* client.call(`${AUTH_BASE_URL}${CONNECT_POLL_PATH}`, {
      method: "POST",
      headers: JSON_HEADERS,
      body: JSON.stringify({
        session_id: state.sessionId,
        ...(state.pollSecret ? { poll_secret: state.pollSecret } : {}),
        ...deviceReport(),
      }),
      cache: "no-store",
    });

    if (!result.ok) {
      const text = yield* response.text(result);
      const data = parseJson(text) as PollResponse;
      if (data.code === "consent_required") {
        return failedResult("FreePi did not record consent. Please start the login again.");
      }
      if (
        data.code === "denied" ||
        data.code === "access_denied" ||
        (result.status === 502 && data.code === "upstream_error" && data.message === "access_denied")
      ) {
        return failedResult("FreePi sign-in was denied or cancelled.");
      }
      if (result.status === 410 || data.code === "expired" || data.message === "expired_token") {
        return failedResult("The FreePi sign-in session expired. Please start the login again.");
      }
      if (data.code === "account_ceiling") {
        return failedResult(data.message?.trim() || response.failure(result, text, "web sign-in poll endpoint"));
      }
      if (result.status === 409 && data.code === "already_used") {
        return failedResult("The browser sign-in completed, but the reply was lost. Please start the login again.");
      }
      return failedResult(response.failure(result, text, "web sign-in poll endpoint"));
    }

    if (result.status === 202) return pendingResult();

    const data = yield* response.jsonOr<PollResponse>(result, {});
    if (data.code === "consent_required") {
      return failedResult("FreePi consent was not recorded. Please try again.");
    }
    if (data.code === "denied" || data.code === "access_denied") {
      return failedResult("FreePi sign-in was denied or cancelled.");
    }
    if (data.code === "expired") {
      return failedResult("The FreePi sign-in session expired. Please start the login again.");
    }
    const token = data.token?.trim() ?? "";
    if (!token) return pendingResult(data.retry_after);

    const claims = tokenClaims(token);
    const email = claimText(claims, ["email", "preferred_username", "name", "sub"]);
    const accountId = claimText(claims, ["sub", "user_id", "uid"]);

    return {
      accessToken: token,
      refreshToken: token,
      expiresAt: tokenExpiry(token),
      email: email || `freepi-${runtime.hash(token).slice(0, 16)}`,
      ...(accountId ? { accountId } : {}),
    } satisfies OAuthResult;
  });

  return { startDeviceFlow, pollDeviceAuth };
}
