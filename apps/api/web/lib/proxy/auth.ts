import { Effect } from "effect";
import { AuthService, type AccountModelAvailability } from "@opendum/auth";
import {
  disabledModelsCacheDelete,
  refreshFailuresClear,
  validationCacheDelete,
  lastUsedPingDelete,
} from "@opendum/database/queries/runtime";
import { fromEffect } from "@opendum/api/web/lib/task";
import { registry } from "@opendum/api/web/lib/proxy/models";

export type { AccountModelAvailability };

export const invalidateDisabled = Effect.fn("invalidateDisabled")(function* (
  userId: string
) {
  yield* fromEffect(
    Effect.ignore(disabledModelsCacheDelete([userId])),
    "Failed to invalidate cache"
  );
});

export const clearFails = Effect.fn("clearFails")(function* (accountId: string) {
  yield* fromEffect(
    Effect.ignore(refreshFailuresClear([accountId])),
    "Failed to invalidate cache"
  );
});

export const invalidateValidation = Effect.fn("invalidateValidation")(function* (
  keyHash: string,
  apiKeyId?: string
) {
  const apiKeyIds = apiKeyId ? [apiKeyId] : [];
  yield* fromEffect(
    Effect.all(
      [
        Effect.ignore(validationCacheDelete([keyHash])),
        Effect.ignore(lastUsedPingDelete(apiKeyIds)),
      ],
      { concurrency: "unbounded" }
    ),
    "Failed to invalidate cache"
  );
});

export const modelAvailability = Effect.fn("modelAvailability")(function* (
  userId: string,
  options: { includeInactiveAccounts?: boolean } = {}
) {
  const service = new AuthService(registry);
  return yield* fromEffect(
    service.availability(userId, false, options),
    "Failed to load account availability"
  );
});

export function usable(model: string, availability: AccountModelAvailability): boolean {
  const service = new AuthService(registry);
  return service.usable(model, availability);
}
