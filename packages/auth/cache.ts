import { Effect } from "effect";
import {
  lastUsedPingDelete,
  lastUsedPingInsert,
  validationCacheDelete,
  validationCacheGet,
  validationCacheSet,
} from "@opendum/database/queries/runtime";
import { touchLastUsed } from "@opendum/database/queries";
import { ignore, tryAsync } from "@opendum/platform/best-effort";
import type { RateLimitRule } from "@opendum/auth/types";

export const VALID_TTL = 45;
export const INVALID_TTL = 10;
const TOUCH_TTL = 60;

export type Cached = {
  valid: boolean;
  userId?: string;
  apiKeyId?: string;
  modelAccessMode?: string;
  modelAccessList?: string[];
  accountAccessMode?: string;
  accountAccessList?: string[];
  roamingEnabled?: boolean;
  expiresAtMs?: number;
  rateLimitRules?: RateLimitRule[];
  error?: string;
};

export type Cache = {
  get(keyHash: string): Effect.Effect<Cached | null>;
  set(keyHash: string, value: Cached, ttlSeconds: number): Effect.Effect<void>;
  touch(apiKeyId: string): Effect.Effect<void>;
  invalidate(keyHash: string, apiKeyId: string): Effect.Effect<void>;
};

export function createCache(): Cache {
  return {
    get: (keyHash) =>
      tryAsync(async () => {
        const value = await Effect.runPromise(validationCacheGet(keyHash));
        return (value as Cached | null) ?? null;
      }, null),
    set: (keyHash, value, ttlSeconds) =>
      ignore(() => Effect.runPromise(validationCacheSet(keyHash, value, ttlSeconds))),
    touch: (apiKeyId) => {
      if (!apiKeyId) return Effect.void;
      return ignore(async () => {
        const inserted = await Effect.runPromise(lastUsedPingInsert(apiKeyId, TOUCH_TTL));
        if (!inserted) return;
        await Effect.runPromise(touchLastUsed(apiKeyId));
      });
    },
    invalidate: (keyHash, apiKeyId) =>
      ignore(async () => {
        await Effect.runPromise(validationCacheDelete([keyHash]));
        if (apiKeyId) await Effect.runPromise(lastUsedPingDelete([apiKeyId]));
      }),
  };
}
