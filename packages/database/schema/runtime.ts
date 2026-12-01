import { index, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";
import { providerAccount } from "@opendum/database/schema/accounts";

export const apiKeyValidationCache = pgTable(
  "api_key_validation_cache",
  {
    keyHash: text("keyHash").primaryKey(),
    value: jsonb("value").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("api_key_validation_cache_expiresAt_idx").on(table.expiresAt)],
);

export const apiKeyLastUsedPing = pgTable(
  "api_key_last_used_ping",
  {
    apiKeyId: text("apiKeyId").primaryKey(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("api_key_last_used_ping_expiresAt_idx").on(table.expiresAt)],
);

export const apiKeyRateWindow = pgTable(
  "api_key_rate_window",
  {
    apiKeyId: text("apiKeyId").notNull(),
    target: text("target").notNull(),
    window: text("window").notNull(),
    bucket: timestamp("bucket", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("api_key_rate_window_identity_key").on(table.apiKeyId, table.target, table.window, table.bucket),
    index("api_key_rate_window_expiresAt_idx").on(table.expiresAt),
  ],
);

export const userDisabledModelsCache = pgTable(
  "user_disabled_models_cache",
  {
    userId: text("userId").primaryKey(),
    models: jsonb("models").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("user_disabled_models_cache_expiresAt_idx").on(table.expiresAt)],
);

export const accountAffinity = pgTable(
  "account_affinity",
  {
    userId: text("userId").notNull(),
    scope: text("scope").notNull().default(""),
    accountId: text("accountId").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("account_affinity_user_scope_key").on(table.userId, table.scope),
    index("account_affinity_expiresAt_idx").on(table.expiresAt),
  ],
);

export const modelSaturation = pgTable(
  "model_saturation",
  {
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    strikes: integer("strikes").notNull().default(0),
    strikesSince: timestamp("strikesSince", { withTimezone: true }).notNull().defaultNow(),
    delayMs: integer("delayMs").notNull().default(0),
    saturatedUntil: timestamp("saturatedUntil", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("model_saturation_provider_model_key").on(table.provider, table.model),
  ],
);

export const providerFallbackState = pgTable(
  "provider_fallback_state",
  {
    provider: text("provider").primaryKey(),
    strikes: integer("strikes").notNull().default(0),
    strikesSince: timestamp("strikesSince", { withTimezone: true }).notNull().defaultNow(),
    stickyUntil: timestamp("stickyUntil", { withTimezone: true }),
  },
);

export const providerRefreshLock = pgTable(
  "provider_refresh_lock",
  {
    accountId: text("accountId").primaryKey(),
    owner: text("owner").notNull(),
    lockedUntil: timestamp("lockedUntil", { withTimezone: true }).notNull(),
  },
);

export const providerRefreshFailures = pgTable(
  "provider_refresh_failures",
  {
    accountId: text("accountId").primaryKey(),
    failures: integer("failures").notNull().default(0),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
);

export const providerAccountError = pgTable(
  "provider_account_error",
  {
    id: text("id").primaryKey(),
    providerAccountId: text("providerAccountId")
      .notNull()
      .references(() => providerAccount.id, { onDelete: "cascade" }),
    ownerUserId: text("ownerUserId").notNull(),
    model: text("model"),
    errorCode: integer("errorCode").notNull(),
    errorMessage: text("errorMessage").notNull(),
    createdAt: timestamp("createdAt", { withTimezone: true }).notNull().defaultNow(),
    dedupeKey: text("dedupeKey").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("provider_account_error_account_dedupe_key").on(table.providerAccountId, table.dedupeKey),
    index("provider_account_error_account_created_idx").on(table.providerAccountId, table.createdAt),
    index("provider_account_error_expiresAt_idx").on(table.expiresAt),
  ],
);

export const providerCredits = pgTable(
  "provider_credits",
  {
    accountId: text("accountId").primaryKey(),
    credits: integer("credits").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("provider_credits_expiresAt_idx").on(table.expiresAt)],
);

export const quotaCache = pgTable(
  "quota_cache",
  {
    cacheKey: text("cacheKey").primaryKey(),
    entry: jsonb("entry").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("quota_cache_expiresAt_idx").on(table.expiresAt)],
);

export const providerQuotaSnapshot = pgTable(
  "provider_quota_snapshot",
  {
    accountId: text("accountId").primaryKey(),
    snapshot: jsonb("snapshot").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("provider_quota_snapshot_expiresAt_idx").on(table.expiresAt)],
);

export const providerSignatureCache = pgTable(
  "provider_signature_cache",
  {
    keyHash: text("keyHash").primaryKey(),
    signature: text("signature").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [index("provider_signature_cache_expiresAt_idx").on(table.expiresAt)],
);

export const providerPerformanceSample = pgTable(
  "provider_performance_sample",
  {
    model: text("model").notNull(),
    provider: text("provider").notNull(),
    metrics: jsonb("metrics").notNull(),
    expiresAt: timestamp("expiresAt", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("provider_performance_sample_model_provider_key").on(table.model, table.provider),
    index("provider_performance_sample_expiresAt_idx").on(table.expiresAt),
  ],
);
