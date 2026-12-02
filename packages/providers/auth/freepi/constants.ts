import { Result } from "effect";

import type { ProviderEntry } from "@opendum/providers/spec";

export const AUTH_BASE_URL = "https://api.freepi.ai";
export const API_BASE_URL = `${AUTH_BASE_URL}/v1`;

export const CONNECT_START_PATH = "/auth/connect/start";
export const CONNECT_POLL_PATH = "/auth/connect/poll";
export const ME_PATH = "/me";
export const CATALOG_PATH = "/client-version";

export const CLIENT_VERSION = "0.6.28";
export const CONSENT_VERSION = "4";

export const DEVICE_EXPIRY = 1800;
export const POLLING_INTERVAL_SECONDS = 2;

export const DEFAULT_TOKEN_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;
export const MIN_TOKEN_LIFETIME_MS = 60 * 60 * 1000;
export const REFRESH_BUFFER_MS = 24 * 60 * 60 * 1000;

export const MAX_OUTPUT_TOKENS = 32768;
export const DEFAULT_CONTEXT_WINDOW = 262144;
export const DEEPSEEK_CONTEXT_WINDOW = 420000;

export const CONTEXT_WINDOWS: Readonly<Record<string, number>> = {
  particle: 420000,
  "deepseek-v4-flash": 420000,
  "deepseek-v4-pro": 420000,
  "glm-5.3-flash": 420000,
  "hy4-flash": 420000,
  "ling-3.1-flash": 420000,
  "solar-mini-4": 420000,
  fusion: 420000,
  "🧨 fusion": 420000,
  "ling-3.0-tiny": 262144,
  "ling-3.0-flash": 262144,
  "qwen3.5-35b-darkbloom": 262144,
  "gpt-oss-20b": 131072,
  "qwen3.7-flash": 185000,
  "gpt-6.2-astra": 195000,
  "deepseek-v4.1-flash-1017-ultrafast": 200000,
  "deepseek-v4.1-flash-600tps": 200000,
  "abliterated-large-v2": 200000,
};

export interface TokenClaims {
  exp?: number;
  email?: string;
  preferred_username?: string;
  name?: string;
  sub?: string;
  user_id?: string;
  uid?: string;
}

export function tokenClaims(token: string): TokenClaims | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  const decoded = Result.try({
    try: () => {
      const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
      const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
      return JSON.parse(atob(padded)) as unknown;
    },
    catch: () => null,
  });
  if (Result.isFailure(decoded)) return null;
  const claims = decoded.success;
  if (claims === null || typeof claims !== "object" || Array.isArray(claims)) return null;
  return claims as TokenClaims;
}

export function tokenExpiry(token: string): Date {
  const exp = tokenClaims(token)?.exp;
  if (typeof exp === "number" && Number.isFinite(exp)) {
    return new Date(Math.max(exp * 1000, Date.now() + MIN_TOKEN_LIFETIME_MS));
  }
  return new Date(Date.now() + DEFAULT_TOKEN_LIFETIME_MS);
}

export function contextWindowFor(modelId: string): number {
  const id = modelId.slice(modelId.lastIndexOf("/") + 1);
  if (id in CONTEXT_WINDOWS) return CONTEXT_WINDOWS[id] as number;
  if (id.startsWith("deepseek-v4.1-flash") || id.startsWith("deepseek-v4-flash")) {
    return DEEPSEEK_CONTEXT_WINDOW;
  }
  return DEFAULT_CONTEXT_WINDOW;
}

export const PROVIDER: ProviderEntry = {
  spec: {
    key: "freepi",
    slug: "freepi",
    label: "FreePi",
    category: "oauth",
    showTier: false,
    authMethods: ["device_code"],
    supportsQuota: true,
    displayOrder: 15,
    navOrder: 14,
  },
};
