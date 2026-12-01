import { Effect } from "effect";
import { db, pinnedProvider, accountModelHealth } from "@opendum/database";
import { accountErrorList, accountErrorListMany, accountErrorDelete } from "@opendum/database/queries/runtime";
import { fromEffect, fromPromise } from "@opendum/api/web/lib/task";
import { asc, eq, inArray } from "drizzle-orm";
import { PROVIDER_ACCOUNT_KEYS } from "@opendum/api/web/services/account-providers";
import {
  AUTO_PIN_SENTINEL,
  type HealthRow,
  type AccountReadOptions,
} from "@opendum/api/web/services/accounts/types";

export type ErrorEntry = {
  id: string;
  model: string | null;
  errorCode: number;
  errorMessage: string;
  createdAt: string;
};

export class ErrorHistory {
  static toEntry(entry: {
    id: string;
    model: string | null;
    errorCode: number;
    errorMessage: string;
    createdAt: string;
  }): ErrorEntry {
    return {
      id: entry.id,
      model: entry.model,
      errorCode: entry.errorCode,
      errorMessage: entry.errorMessage,
      createdAt: entry.createdAt,
    };
  }

  static readonly read = Effect.fn("accounts.readErrorHistory")(function* (
    accountId: string,
    limit: number
  ) {
    const entries = yield* fromEffect(
      accountErrorList(accountId, Math.max(0, limit)),
      "Failed to read error history"
    );
    return entries.map((entry) => ErrorHistory.toEntry(entry));
  });

  static readonly readMany = Effect.fn("accounts.readErrorHistories")(function* (
    accountIds: string[],
    limit: number
  ) {
    const grouped = yield* fromEffect(
      accountErrorListMany(accountIds, Math.max(0, limit)),
      "Failed to read error history"
    );
    return Object.fromEntries(
      Object.entries(grouped).map(([accountId, entries]) => [
        accountId,
        entries.map((entry) => ErrorHistory.toEntry(entry)),
      ])
    );
  });

  static readonly remove = Effect.fn("accounts.deleteErrorHistory")(function* (
    accountId: string
  ) {
    yield* fromEffect(
      Effect.ignore(accountErrorDelete([accountId])),
      "Failed to delete error history"
    );
  });
}

export class HealthRows {
  static readonly load = Effect.fn("accounts.getAccountSummaryHealthRows")(function* (
    accountIds: string[]
  ) {
    if (accountIds.length === 0) return [] as HealthRow[];

    return yield* fromPromise(
      () =>
        db
          .select({
            providerAccountId: accountModelHealth.providerAccountId,
            status: accountModelHealth.status,
            statusChangedAt: accountModelHealth.statusChangedAt,
            consecutiveErrors: accountModelHealth.consecutiveErrors,
            lastErrorAt: accountModelHealth.lastErrorAt,
            lastErrorCode: accountModelHealth.lastErrorCode,
            lastSuccessAt: accountModelHealth.lastSuccessAt,
            unhealthyCountUpdatedAt: accountModelHealth.unhealthyCountUpdatedAt,
          })
          .from(accountModelHealth)
          .where(inArray(accountModelHealth.providerAccountId, accountIds)),
      "Failed to load account health rows"
    );
  });
}

export class Pins {
  static readonly load = Effect.fn("accounts.getPinnedProviderKeys")(function* (
    userId: string,
    providersWithAccounts?: Iterable<string>,
    options: AccountReadOptions = {}
  ) {
    const rows = yield* fromPromise(
      () =>
        db
          .select({ providerKey: pinnedProvider.providerKey })
          .from(pinnedProvider)
          .where(eq(pinnedProvider.userId, userId))
          .orderBy(asc(pinnedProvider.createdAt)),
      "Failed to load pinned providers"
    );

    if (rows.length === 0 && providersWithAccounts && options.autoPin !== false) {
      const providerSet = new Set(providersWithAccounts);
      const autoPinKeys = PROVIDER_ACCOUNT_KEYS.filter((provider) =>
        providerSet.has(provider)
      ).slice(0, 5);
      const rowsToInsert = [
        ...autoPinKeys.map((providerKey) => ({ userId, providerKey })),
        { userId, providerKey: AUTO_PIN_SENTINEL },
      ];

      yield* fromPromise(
        () =>
          db
            .insert(pinnedProvider)
            .values(rowsToInsert)
            .onConflictDoNothing({
              target: [pinnedProvider.userId, pinnedProvider.providerKey],
            }),
        "Failed to pin providers"
      ).pipe(Effect.ignore);

      return autoPinKeys;
    }

    return rows.map((row) => row.providerKey);
  });
}
