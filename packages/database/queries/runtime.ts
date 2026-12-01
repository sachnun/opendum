import { sql, type SQL } from "drizzle-orm";
import { Effect } from "effect";
import { db, type DbExecutor } from "@opendum/database/client";
import { tryDb } from "@opendum/database/errors";
import {
  accountAffinity,
  apiKeyLastUsedPing,
  apiKeyRateWindow,
  apiKeyValidationCache,
  modelSaturation,
  providerAccountError,
  providerCredits,
  providerFallbackState,
  providerPerformanceSample,
  providerQuotaSnapshot,
  providerRefreshFailures,
  providerRefreshLock,
  providerSignatureCache,
  quotaCache,
  userDisabledModelsCache,
} from "@opendum/database/schema/runtime";

type Executor = DbExecutor;

function cleanup(name: string, run: () => Promise<unknown>): Effect.Effect<void> {
  return tryDb(name, run).pipe(
    Effect.asVoid,
    Effect.tapError((error) => Effect.logWarning("runtime write failed").pipe(Effect.annotateLogs({ operation: name, error: error.message }))),
    Effect.ignore
  );
}

export function cleanupExpired(database: Executor = db): Effect.Effect<void> {
  return Effect.gen(function* () {
    const at = new Date();
    yield* cleanup("runtime.cleanupValidation", () =>
      database.delete(apiKeyValidationCache).where(sql`${apiKeyValidationCache.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupLastUsed", () =>
      database.delete(apiKeyLastUsedPing).where(sql`${apiKeyLastUsedPing.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupRateWindows", () =>
      database.delete(apiKeyRateWindow).where(sql`${apiKeyRateWindow.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupDisabledCache", () =>
      database.delete(userDisabledModelsCache).where(sql`${userDisabledModelsCache.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupAffinity", () =>
      database.delete(accountAffinity).where(sql`${accountAffinity.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupSaturation", () =>
      database.delete(modelSaturation).where(sql`${modelSaturation.saturatedUntil} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupFallback", () =>
      database.delete(providerFallbackState).where(
        sql`${providerFallbackState.stickyUntil} is null and ${providerFallbackState.strikes} = 0`
      )
    );
    yield* cleanup("runtime.cleanupRefreshFailures", () =>
      database.delete(providerRefreshFailures).where(sql`${providerRefreshFailures.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupAccountErrors", () =>
      database.delete(providerAccountError).where(sql`${providerAccountError.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupCredits", () =>
      database.delete(providerCredits).where(sql`${providerCredits.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupQuotaCache", () =>
      database.delete(quotaCache).where(sql`${quotaCache.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupQuotaSnapshots", () =>
      database.delete(providerQuotaSnapshot).where(sql`${providerQuotaSnapshot.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupSignatures", () =>
      database.delete(providerSignatureCache).where(sql`${providerSignatureCache.expiresAt} <= ${at}`)
    );
    yield* cleanup("runtime.cleanupPerformance", () =>
      database.delete(providerPerformanceSample).where(sql`${providerPerformanceSample.expiresAt} <= ${at}`)
    );
  }).pipe(Effect.orElseSucceed(() => undefined));
}

export function cleanupExpiredSql(): Effect.Effect<void> {
  return cleanup("runtime.cleanupExpiredSql", () =>
    db.execute(sql`
      delete from api_key_validation_cache where "expiresAt" <= now();
      delete from api_key_last_used_ping where "expiresAt" <= now();
      delete from api_key_rate_window where "expiresAt" <= now();
      delete from user_disabled_models_cache where "expiresAt" <= now();
      delete from account_affinity where "expiresAt" <= now();
      delete from model_saturation where "saturatedUntil" <= now();
      delete from provider_refresh_failures where "expiresAt" <= now();
      delete from provider_account_error where "expiresAt" <= now();
      delete from provider_credits where "expiresAt" <= now();
      delete from quota_cache where "expiresAt" <= now();
      delete from provider_quota_snapshot where "expiresAt" <= now();
      delete from provider_signature_cache where "expiresAt" <= now();
      delete from provider_performance_sample where "expiresAt" <= now();
      delete from provider_refresh_lock where "lockedUntil" <= now();
    `)
  ).pipe(Effect.asVoid);
}

export type ValidationCacheRow = { value: unknown };

export function validationCacheGet(keyHash: string, database: Executor = db): Effect.Effect<unknown> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.validationGet", () =>
      database.select({ value: apiKeyValidationCache.value }).from(apiKeyValidationCache)
        .where(sql`${apiKeyValidationCache.keyHash} = ${keyHash} and ${apiKeyValidationCache.expiresAt} > now()`)
        .limit(1)
    );
    return rows[0]?.value ?? null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function validationCacheSet(keyHash: string, value: unknown, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.validationSet", () =>
    database.insert(apiKeyValidationCache)
      .values({ keyHash, value: value as never, expiresAt: sql`now() + make_interval(secs => ${String(Math.max(1, Math.round(ttlSeconds)))})` })
      .onConflictDoUpdate({
        target: apiKeyValidationCache.keyHash,
        set: { value: sql`excluded."value"`, expiresAt: sql`now() + make_interval(secs => ${String(Math.max(1, Math.round(ttlSeconds)))})` },
      })
  ).pipe(Effect.asVoid);
}

export function validationCacheDelete(keyHashes: string[], database: Executor = db): Effect.Effect<void> {
  if (keyHashes.length === 0) return Effect.void;
  return cleanup("runtime.validationDelete", () =>
    database.delete(apiKeyValidationCache).where(sql`${apiKeyValidationCache.keyHash} = any(${keyHashes})`)
  ).pipe(Effect.asVoid);
}

export function lastUsedPingInsert(apiKeyId: string, ttlSeconds: number, database: Executor = db): Effect.Effect<boolean> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.lastUsedPingInsert", () =>
      database.insert(apiKeyLastUsedPing)
        .values({ apiKeyId, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
        .onConflictDoNothing({ target: apiKeyLastUsedPing.apiKeyId })
        .returning({ apiKeyId: apiKeyLastUsedPing.apiKeyId })
    );
    return rows.length > 0;
  }).pipe(Effect.catch(() => Effect.succeed(false)));
}

export function lastUsedPingDelete(apiKeyIds: string[], database: Executor = db): Effect.Effect<void> {
  if (apiKeyIds.length === 0) return Effect.void;
  return cleanup("runtime.lastUsedPingDelete", () =>
    database.delete(apiKeyLastUsedPing).where(sql`${apiKeyLastUsedPing.apiKeyId} = any(${apiKeyIds})`)
  ).pipe(Effect.asVoid);
}

export type RateWindowOutcome = {
  allowed: boolean;
  current: number;
};

export function rateWindowIncrement(
  params: { apiKeyId: string; target: string; window: string; limit: number; seconds: number },
  database: Executor = db
): Effect.Effect<RateWindowOutcome | null> {
  const bucket = sql`to_timestamp(floor(extract(epoch from now()) / ${params.seconds}) * ${params.seconds})`;
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.rateWindowIncrement", () =>
      database.insert(apiKeyRateWindow)
        .values({
          apiKeyId: params.apiKeyId,
          target: params.target,
          window: params.window,
          bucket: bucket as never,
          count: 1,
          expiresAt: sql`now() + make_interval(secs => ${String(params.seconds + 1)})`,
        })
        .onConflictDoUpdate({
          target: [apiKeyRateWindow.apiKeyId, apiKeyRateWindow.target, apiKeyRateWindow.window, apiKeyRateWindow.bucket],
          set: { count: sql`${apiKeyRateWindow.count} + 1` },
          where: sql`${apiKeyRateWindow.count} < ${params.limit}`,
        })
        .returning({ count: apiKeyRateWindow.count })
    );
    const row = rows[0];
    if (row) return { allowed: true, current: row.count };
    const blocked = yield* tryDb("runtime.rateWindowCurrent", () =>
      database.select({ count: apiKeyRateWindow.count }).from(apiKeyRateWindow)
        .where(sql`
          ${apiKeyRateWindow.apiKeyId} = ${params.apiKeyId} and
          ${apiKeyRateWindow.target} = ${params.target} and
          ${apiKeyRateWindow.window} = ${params.window} and
          ${apiKeyRateWindow.bucket} = ${bucket}
        `)
        .limit(1)
    );
    return { allowed: false, current: blocked[0]?.count ?? params.limit };
  }).pipe(
    Effect.tapError((error) => Effect.logWarning("runtime rate window failed").pipe(Effect.annotateLogs({ error: error.message }))),
    Effect.catch(() => Effect.succeed(null))
  );
}

export function rateWindowCurrents(
  params: Array<{ apiKeyId: string; target: string; window: string; seconds: number }>,
  database: Executor = db
): Effect.Effect<Map<string, number>> {
  return Effect.gen(function* () {
    const out = new Map<string, number>();
    if (params.length === 0) return out;
    const conditions: SQL[] = params.map((entry) => sql`
      (${apiKeyRateWindow.apiKeyId} = ${entry.apiKeyId} and
       ${apiKeyRateWindow.target} = ${entry.target} and
       ${apiKeyRateWindow.window} = ${entry.window} and
       ${apiKeyRateWindow.bucket} = to_timestamp(floor(extract(epoch from now()) / ${entry.seconds}) * ${entry.seconds}))
    `);
    const where = sql.join(conditions, sql` or `);
    const rows = yield* tryDb("runtime.rateWindowCurrents", () =>
      database.select({
        apiKeyId: apiKeyRateWindow.apiKeyId,
        target: apiKeyRateWindow.target,
        window: apiKeyRateWindow.window,
        count: apiKeyRateWindow.count,
      }).from(apiKeyRateWindow).where(where)
    );
    for (const row of rows) out.set(`${row.apiKeyId}:${row.target}:${row.window}`, row.count);
    return out;
  }).pipe(Effect.catch(() => Effect.succeed(new Map<string, number>())));
}

export function disabledModelsCacheGet(userId: string, database: Executor = db): Effect.Effect<string[] | null> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.disabledModelsGet", () =>
      database.select({ models: userDisabledModelsCache.models }).from(userDisabledModelsCache)
        .where(sql`${userDisabledModelsCache.userId} = ${userId} and ${userDisabledModelsCache.expiresAt} > now()`)
        .limit(1)
    );
    const raw = rows[0]?.models;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const models = (raw as { models?: unknown }).models;
    return Array.isArray(models) ? models.filter((entry): entry is string => typeof entry === "string") : null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function disabledModelsCacheSet(userId: string, models: string[], ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.disabledModelsSet", () =>
    database.insert(userDisabledModelsCache)
      .values({ userId, models: { models } as never, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: userDisabledModelsCache.userId,
        set: { models: sql`excluded."models"`, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` },
      })
  ).pipe(Effect.asVoid);
}

export function disabledModelsCacheDelete(userIds: string[], database: Executor = db): Effect.Effect<void> {
  if (userIds.length === 0) return Effect.void;
  return cleanup("runtime.disabledModelsDelete", () =>
    database.delete(userDisabledModelsCache).where(sql`${userDisabledModelsCache.userId} = any(${userIds})`)
  ).pipe(Effect.asVoid);
}

export function affinityGet(userId: string, scope: string, database: Executor = db): Effect.Effect<string> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.affinityGet", () =>
      database.select({ accountId: accountAffinity.accountId }).from(accountAffinity)
        .where(sql`
          ${accountAffinity.userId} = ${userId} and
          ${accountAffinity.scope} = ${scope} and
          ${accountAffinity.expiresAt} > now()
        `)
        .limit(1)
    );
    return rows[0]?.accountId ?? "";
  }).pipe(Effect.catch(() => Effect.succeed("")));
}

export function affinitySet(userId: string, accountId: string, scope: string, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.affinitySet", () =>
    database.insert(accountAffinity)
      .values({ userId, scope, accountId, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: [accountAffinity.userId, accountAffinity.scope],
        set: { accountId: sql`excluded."accountId"`, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` },
      })
  ).pipe(Effect.asVoid);
}

export type SaturationRow = { strikes: number; delayMs: number; remainingMs: number };

export function saturationGet(provider: string, model: string, database: Executor = db): Effect.Effect<SaturationRow | null> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.saturationGet", () =>
      database.select().from(modelSaturation)
        .where(sql`
          ${modelSaturation.provider} = ${provider} and
          ${modelSaturation.model} = ${model} and
          ${modelSaturation.saturatedUntil} > now()
        `)
        .limit(1)
    );
    const row = rows[0];
    if (!row) return null;
    const remainingMs = Math.max(0, row.saturatedUntil.getTime() - Date.now());
    return { strikes: row.strikes, delayMs: row.delayMs, remainingMs };
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function saturationHold(
  params: { provider: string; model: string; delayMs: number; maxStrikes: number },
  database: Executor = db
): Effect.Effect<number> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.saturationHold", () =>
      database.insert(modelSaturation)
        .values({
          provider: params.provider,
          model: params.model,
          strikes: 1,
          delayMs: params.delayMs,
          saturatedUntil: sql`now() + make_interval(secs => ${String(Math.max(1, Math.round(params.delayMs)))} / 1000.0)`,
        })
        .onConflictDoUpdate({
          target: [modelSaturation.provider, modelSaturation.model],
          set: {
            strikes: sql`case when ${modelSaturation.saturatedUntil} <= now() then 1 else ${modelSaturation.strikes} + 1 end`,
            strikesSince: sql`case when ${modelSaturation.saturatedUntil} <= now() then now() else ${modelSaturation.strikesSince} end`,
            delayMs: sql`excluded."delayMs"`,
            saturatedUntil: sql`excluded."saturatedUntil"`,
          },
        })
        .returning({ strikes: modelSaturation.strikes })
    );
    return rows[0]?.strikes ?? 1;
  }).pipe(Effect.catch(() => Effect.succeed(1)));
}

export function saturationClear(provider: string, model: string, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.saturationClear", () =>
    database.delete(modelSaturation).where(
      sql`${modelSaturation.provider} = ${provider} and ${modelSaturation.model} = ${model}`
    )
  ).pipe(Effect.asVoid);
}

export function fallbackSticky(provider: string, database: Executor = db): Effect.Effect<boolean> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.fallbackSticky", () =>
      database.select({ stickyUntil: providerFallbackState.stickyUntil }).from(providerFallbackState)
        .where(sql`${providerFallbackState.provider} = ${provider} and ${providerFallbackState.stickyUntil} > now()`)
        .limit(1)
    );
    return rows.length > 0;
  }).pipe(Effect.catch(() => Effect.succeed(false)));
}

export function fallbackStrike(provider: string, params: { strikeLimit: number; strikeWindowSeconds: number; stickySeconds: number }, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.fallbackStrike", () =>
    database.insert(providerFallbackState)
      .values({ provider, strikes: 1 })
      .onConflictDoUpdate({
        target: providerFallbackState.provider,
        set: {
          strikes: sql`case when ${providerFallbackState.strikesSince} < now() - ${`${params.strikeWindowSeconds} seconds`}::interval then 1 else ${providerFallbackState.strikes} + 1 end`,
          strikesSince: sql`case when ${providerFallbackState.strikesSince} < now() - ${`${params.strikeWindowSeconds} seconds`}::interval then now() else ${providerFallbackState.strikesSince} end`,
          stickyUntil: sql`case when (case when ${providerFallbackState.strikesSince} < now() - ${`${params.strikeWindowSeconds} seconds`}::interval then 1 else ${providerFallbackState.strikes} + 1 end) >= ${params.strikeLimit}
            then now() + ${`${params.stickySeconds} seconds`}::interval else ${providerFallbackState.stickyUntil} end`,
        },
      })
  ).pipe(Effect.asVoid);
}

export function fallbackClear(provider: string, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.fallbackClear", () =>
    database.insert(providerFallbackState)
      .values({ provider, strikes: 0, stickyUntil: null })
      .onConflictDoUpdate({
        target: providerFallbackState.provider,
        set: { strikes: sql`0`, stickyUntil: sql`null` },
      })
  ).pipe(Effect.asVoid);
}

export type RefreshLock = { accountId: string; owner: string };

export function refreshLockAcquire(accountId: string, owner: string, ttlSeconds: number, database: Executor = db): Effect.Effect<RefreshLock | null> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.refreshLockAcquire", () =>
      database.insert(providerRefreshLock)
        .values({ accountId, owner, lockedUntil: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
        .onConflictDoUpdate({
          target: providerRefreshLock.accountId,
          set: { owner: sql`excluded."owner"`, lockedUntil: sql`excluded."lockedUntil"` },
          where: sql`${providerRefreshLock.lockedUntil} <= now() or ${providerRefreshLock.owner} = excluded."owner"`,
        })
        .returning({ accountId: providerRefreshLock.accountId, owner: providerRefreshLock.owner })
    );
    const row = rows[0];
    return row ? { accountId: row.accountId, owner: row.owner } : null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function refreshLockRelease(accountId: string, owner: string, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.refreshLockRelease", () =>
    database.delete(providerRefreshLock).where(
      sql`${providerRefreshLock.accountId} = ${accountId} and ${providerRefreshLock.owner} = ${owner}`
    )
  ).pipe(Effect.asVoid);
}

export function refreshFailuresIncrement(accountId: string, ttlSeconds: number, database: Executor = db): Effect.Effect<number> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.refreshFailuresIncrement", () =>
      database.insert(providerRefreshFailures)
        .values({ accountId, failures: 1, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
        .onConflictDoUpdate({
          target: providerRefreshFailures.accountId,
          set: { failures: sql`${providerRefreshFailures.failures} + 1`, expiresAt: sql`excluded."expiresAt"` },
        })
        .returning({ failures: providerRefreshFailures.failures })
    );
    return rows[0]?.failures ?? 1;
  }).pipe(Effect.catch(() => Effect.succeed(1)));
}

export function refreshFailuresClear(accountIds: string[], database: Executor = db): Effect.Effect<void> {
  if (accountIds.length === 0) return Effect.void;
  return cleanup("runtime.refreshFailuresClear", () =>
    database.delete(providerRefreshFailures).where(sql`${providerRefreshFailures.accountId} = any(${accountIds})`)
  ).pipe(Effect.asVoid);
}

export type AccountErrorEntry = {
  id: string;
  providerAccountId: string;
  ownerUserId: string;
  model: string | null;
  errorCode: number;
  errorMessage: string;
  createdAt: string;
};

function errorTtlSeconds(statusCode: number): number {
  return statusCode === 429 ? 3 * 24 * 60 * 60 : 14 * 24 * 60 * 60;
}

export function accountErrorUpsert(
  params: {
    id: string;
    providerAccountId: string;
    ownerUserId: string;
    model: string | null;
    errorCode: number;
    errorMessage: string;
    createdAt: Date;
    dedupeKey: string;
  },
  database: Executor = db
): Effect.Effect<void> {
  const ttl = errorTtlSeconds(params.errorCode);
  return cleanup("runtime.accountErrorUpsert", () =>
    database.insert(providerAccountError)
      .values({
        id: params.id,
        providerAccountId: params.providerAccountId,
        ownerUserId: params.ownerUserId,
        model: params.model,
        errorCode: params.errorCode,
        errorMessage: params.errorMessage,
        createdAt: params.createdAt,
        dedupeKey: params.dedupeKey,
        expiresAt: sql`now() + make_interval(secs => ${String(ttl)})`,
      })
      .onConflictDoUpdate({
        target: [providerAccountError.providerAccountId, providerAccountError.dedupeKey],
        set: {
          errorCode: sql`excluded."errorCode"`,
          errorMessage: sql`excluded."errorMessage"`,
          createdAt: sql`excluded."createdAt"`,
          expiresAt: sql`excluded."expiresAt"`,
        },
      })
  ).pipe(Effect.asVoid);
}

export function accountErrorList(accountId: string, limit: number, database: Executor = db): Effect.Effect<AccountErrorEntry[]> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.accountErrorList", () =>
      database.select().from(providerAccountError)
        .where(sql`${providerAccountError.providerAccountId} = ${accountId} and ${providerAccountError.expiresAt} > now()`)
        .orderBy(sql`${providerAccountError.createdAt} desc`)
        .limit(Math.max(0, limit))
    );
    return rows.map((row) => ({
      id: row.id,
      providerAccountId: row.providerAccountId,
      ownerUserId: row.ownerUserId,
      model: row.model,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      createdAt: row.createdAt.toISOString(),
    }));
  }).pipe(Effect.catch(() => Effect.succeed([])));
}

export function accountErrorListMany(accountIds: string[], limit: number, database: Executor = db): Effect.Effect<Record<string, AccountErrorEntry[]>> {
  return Effect.gen(function* () {
    const out: Record<string, AccountErrorEntry[]> = {};
    if (accountIds.length === 0) return out;
    const rows = yield* tryDb("runtime.accountErrorListMany", () =>
      database.select().from(providerAccountError)
        .where(sql`${providerAccountError.providerAccountId} = any(${accountIds}) and ${providerAccountError.expiresAt} > now()`)
        .orderBy(sql`${providerAccountError.createdAt} desc`)
        .limit(Math.max(0, limit))
    );
    for (const accountId of accountIds) out[accountId] = [];
    for (const row of rows) {
      const list = out[row.providerAccountId];
      if (!list || list.length >= limit) continue;
      list.push({
        id: row.id,
        providerAccountId: row.providerAccountId,
        ownerUserId: row.ownerUserId,
        model: row.model,
        errorCode: row.errorCode,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt.toISOString(),
      });
    }
    return out;
  }).pipe(Effect.catch(() => Effect.succeed({})));
}

export function accountErrorDelete(accountIds: string[], database: Executor = db): Effect.Effect<void> {
  if (accountIds.length === 0) return Effect.void;
  return cleanup("runtime.accountErrorDelete", () =>
    database.delete(providerAccountError).where(sql`${providerAccountError.providerAccountId} = any(${accountIds})`)
  ).pipe(Effect.asVoid);
}

export function creditsGet(accountId: string, database: Executor = db): Effect.Effect<number | null> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.creditsGet", () =>
      database.select({ credits: providerCredits.credits }).from(providerCredits)
        .where(sql`${providerCredits.accountId} = ${accountId} and ${providerCredits.expiresAt} > now()`)
        .limit(1)
    );
    return rows[0]?.credits ?? null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function creditsSet(accountId: string, credits: number, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.creditsSet", () =>
    database.insert(providerCredits)
      .values({ accountId, credits, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: providerCredits.accountId,
        set: { credits: sql`excluded."credits"`, expiresAt: sql`excluded."expiresAt"` },
      })
  ).pipe(Effect.asVoid);
}

export function creditsDecrement(accountId: string, cost: number, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.creditsDecrement", () =>
    database.update(providerCredits)
      .set({ credits: sql`greatest(0, ${providerCredits.credits} - ${cost})` })
      .where(sql`${providerCredits.accountId} = ${accountId} and ${providerCredits.credits} > 0 and ${providerCredits.expiresAt} > now()`)
  ).pipe(Effect.asVoid);
}

export type QuotaCacheEntry = { value: unknown };

export function quotaCacheGet(cacheKey: string, database: Executor = db): Effect.Effect<string | null> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.quotaCacheGet", () =>
      database.select({ entry: quotaCache.entry }).from(quotaCache)
        .where(sql`${quotaCache.cacheKey} = ${cacheKey} and ${quotaCache.expiresAt} > now()`)
        .limit(1)
    );
    const entry = rows[0]?.entry;
    return typeof entry === "string" ? entry : entry ? JSON.stringify(entry) : null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

export function quotaCacheSet(cacheKey: string, entry: string, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.quotaCacheSet", () =>
    database.insert(quotaCache)
      .values({ cacheKey, entry: JSON.parse(entry) as never, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: quotaCache.cacheKey,
        set: { entry: sql`excluded."entry"`, expiresAt: sql`excluded."expiresAt"` },
      })
  ).pipe(Effect.asVoid);
}

export function quotaSnapshotSet(accountId: string, snapshot: unknown, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.quotaSnapshotSet", () =>
    database.insert(providerQuotaSnapshot)
      .values({ accountId, snapshot: snapshot as never, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: providerQuotaSnapshot.accountId,
        set: { snapshot: sql`excluded."snapshot"`, expiresAt: sql`excluded."expiresAt"` },
      })
  ).pipe(Effect.asVoid);
}

export function quotaSnapshotGet(accountId: string, database: Executor = db): Effect.Effect<unknown> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.quotaSnapshotGet", () =>
      database.select({ snapshot: providerQuotaSnapshot.snapshot }).from(providerQuotaSnapshot)
        .where(sql`${providerQuotaSnapshot.accountId} = ${accountId} and ${providerQuotaSnapshot.expiresAt} > now()`)
        .limit(1)
    );
    return rows[0]?.snapshot ?? null;
  }).pipe(Effect.catch(() => Effect.succeed(null)));
}

function signatureKeyHash(model: string, sessionId: string, key: string): string {
  return new Bun.CryptoHasher("sha256").update(`${model}\n${sessionId}\n${key}`).digest("hex");
}

export function signatureGet(model: string, sessionId: string, key: string, database: Executor = db): Effect.Effect<string> {
  const keyHash = signatureKeyHash(model, sessionId, key);
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.signatureGet", () =>
      database.select({ signature: providerSignatureCache.signature }).from(providerSignatureCache)
        .where(sql`${providerSignatureCache.keyHash} = ${keyHash} and ${providerSignatureCache.expiresAt} > now()`)
        .limit(1)
    );
    return rows[0]?.signature ?? "";
  }).pipe(Effect.catch(() => Effect.succeed("")));
}

export function signatureSet(model: string, sessionId: string, key: string, signature: string, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  const keyHash = signatureKeyHash(model, sessionId, key);
  return cleanup("runtime.signatureSet", () =>
    database.insert(providerSignatureCache)
      .values({ keyHash, signature, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: providerSignatureCache.keyHash,
        set: { signature: sql`excluded."signature"`, expiresAt: sql`excluded."expiresAt"` },
      })
  ).pipe(Effect.asVoid);
}

export type PerformanceMetrics = { ttftMs: number; tokenRate: number; samples: number; updatedAt: number };

export function performanceGetAll(model: string, database: Executor = db): Effect.Effect<Record<string, PerformanceMetrics>> {
  return Effect.gen(function* () {
    const rows = yield* tryDb("runtime.performanceGetAll", () =>
      database.select({ provider: providerPerformanceSample.provider, metrics: providerPerformanceSample.metrics })
        .from(providerPerformanceSample)
        .where(sql`${providerPerformanceSample.model} = ${model} and ${providerPerformanceSample.expiresAt} > now()`)
    );
    const out: Record<string, PerformanceMetrics> = {};
    for (const row of rows) {
      const metrics = row.metrics as Partial<PerformanceMetrics> | null;
      if (!metrics || typeof metrics !== "object") continue;
      if (typeof metrics.ttftMs !== "number" || typeof metrics.tokenRate !== "number") continue;
      out[row.provider] = {
        ttftMs: metrics.ttftMs,
        tokenRate: metrics.tokenRate,
        samples: typeof metrics.samples === "number" ? metrics.samples : 1,
        updatedAt: typeof metrics.updatedAt === "number" ? metrics.updatedAt : Date.now(),
      };
    }
    return out;
  }).pipe(Effect.catch(() => Effect.succeed({})));
}

export function performanceSet(model: string, provider: string, metrics: PerformanceMetrics, ttlSeconds: number, database: Executor = db): Effect.Effect<void> {
  return cleanup("runtime.performanceSet", () =>
    database.insert(providerPerformanceSample)
      .values({ model, provider, metrics, expiresAt: sql`now() + make_interval(secs => ${String(ttlSeconds)})` })
      .onConflictDoUpdate({
        target: [providerPerformanceSample.model, providerPerformanceSample.provider],
        set: { metrics: sql`excluded."metrics"`, expiresAt: sql`excluded."expiresAt"` },
      })
  ).pipe(Effect.asVoid);
}
