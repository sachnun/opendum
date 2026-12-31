import type { ProviderEntry } from "@opendum/providers/spec";

export const AUTH_BASE_URL = "https://clixad.onrender.com";
export const API_BASE_URL = AUTH_BASE_URL;

export const CHAT_PATH = "/v1/chat/completions";
export const MODELS_PATH = "/v1/models";
export const WALLET_PATH = "/v1/wallet?premium=1";
export const DEVICE_START_PATH = "/v1/auth/device/start";
export const DEVICE_POLL_PATH = "/v1/auth/device/poll";

export const CLIENT_VERSION = "0.0.1-beta.59";
export const CLIENT_HEADER = `cli/${CLIENT_VERSION}`;
export const CLIENT_HEADER_NAME = "X-Clixad-Client";
export const AD_SURFACE_HEADER = "X-Clixad-Ad-Surface";
export const AD_SURFACE_TERMINAL = "terminal";
export const AD_SURFACE_NONE = "none";

export const DEVICE_EXPIRY = 900;
export const POLLING_INTERVAL_SECONDS = 5;

export const DEFAULT_TOKEN_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;
export const REFRESH_BUFFER_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_CONTEXT_WINDOW = 128000;
export const MAX_OUTPUT_TOKENS = 32768;

export function tokenExpiry(): Date {
  return new Date(Date.now() + DEFAULT_TOKEN_LIFETIME_MS);
}

export const PROVIDER: ProviderEntry = {
  spec: {
    key: "clixad",
    slug: "clixad",
    label: "Clixad",
    category: "oauth",
    showTier: false,
    authMethods: ["device_code"],
    supportsQuota: true,
    displayOrder: 16,
    navOrder: 15,
  },
};
