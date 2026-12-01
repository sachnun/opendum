CREATE TABLE "account_affinity" (
	"userId" text NOT NULL,
	"scope" text DEFAULT '' NOT NULL,
	"accountId" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_key_last_used_ping" (
	"apiKeyId" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_key_rate_window" (
	"apiKeyId" text NOT NULL,
	"target" text NOT NULL,
	"window" text NOT NULL,
	"bucket" timestamp with time zone NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "api_key_validation_cache" (
	"keyHash" text PRIMARY KEY NOT NULL,
	"value" jsonb NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "model_saturation" (
	"provider" text NOT NULL,
	"model" text NOT NULL,
	"strikes" integer DEFAULT 0 NOT NULL,
	"strikesSince" timestamp with time zone DEFAULT now() NOT NULL,
	"delayMs" integer DEFAULT 0 NOT NULL,
	"saturatedUntil" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_account_error" (
	"id" text PRIMARY KEY NOT NULL,
	"providerAccountId" text NOT NULL,
	"ownerUserId" text NOT NULL,
	"model" text,
	"errorCode" integer NOT NULL,
	"errorMessage" text NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	"dedupeKey" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_credits" (
	"accountId" text PRIMARY KEY NOT NULL,
	"credits" integer NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_fallback_state" (
	"provider" text PRIMARY KEY NOT NULL,
	"strikes" integer DEFAULT 0 NOT NULL,
	"strikesSince" timestamp with time zone DEFAULT now() NOT NULL,
	"stickyUntil" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "provider_performance_sample" (
	"model" text NOT NULL,
	"provider" text NOT NULL,
	"metrics" jsonb NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_quota_snapshot" (
	"accountId" text PRIMARY KEY NOT NULL,
	"snapshot" jsonb NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_refresh_failures" (
	"accountId" text PRIMARY KEY NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_refresh_lock" (
	"accountId" text PRIMARY KEY NOT NULL,
	"owner" text NOT NULL,
	"lockedUntil" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "provider_signature_cache" (
	"keyHash" text PRIMARY KEY NOT NULL,
	"signature" text NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quota_cache" (
	"cacheKey" text PRIMARY KEY NOT NULL,
	"entry" jsonb NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_disabled_models_cache" (
	"userId" text PRIMARY KEY NOT NULL,
	"models" jsonb NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "provider_account_error" ADD CONSTRAINT "provider_account_error_providerAccountId_provider_account_id_fk" FOREIGN KEY ("providerAccountId") REFERENCES "public"."provider_account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_affinity_user_scope_key" ON "account_affinity" USING btree ("userId","scope");--> statement-breakpoint
CREATE INDEX "account_affinity_expiresAt_idx" ON "account_affinity" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "api_key_last_used_ping_expiresAt_idx" ON "api_key_last_used_ping" USING btree ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "api_key_rate_window_identity_key" ON "api_key_rate_window" USING btree ("apiKeyId","target","window","bucket");--> statement-breakpoint
CREATE INDEX "api_key_rate_window_expiresAt_idx" ON "api_key_rate_window" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "api_key_validation_cache_expiresAt_idx" ON "api_key_validation_cache" USING btree ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "model_saturation_provider_model_key" ON "model_saturation" USING btree ("provider","model");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_account_error_account_dedupe_key" ON "provider_account_error" USING btree ("providerAccountId","dedupeKey");--> statement-breakpoint
CREATE INDEX "provider_account_error_account_created_idx" ON "provider_account_error" USING btree ("providerAccountId","createdAt");--> statement-breakpoint
CREATE INDEX "provider_account_error_expiresAt_idx" ON "provider_account_error" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "provider_credits_expiresAt_idx" ON "provider_credits" USING btree ("expiresAt");--> statement-breakpoint
CREATE UNIQUE INDEX "provider_performance_sample_model_provider_key" ON "provider_performance_sample" USING btree ("model","provider");--> statement-breakpoint
CREATE INDEX "provider_performance_sample_expiresAt_idx" ON "provider_performance_sample" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "provider_quota_snapshot_expiresAt_idx" ON "provider_quota_snapshot" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "provider_signature_cache_expiresAt_idx" ON "provider_signature_cache" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "quota_cache_expiresAt_idx" ON "quota_cache" USING btree ("expiresAt");--> statement-breakpoint
CREATE INDEX "user_disabled_models_cache_expiresAt_idx" ON "user_disabled_models_cache" USING btree ("expiresAt");