ALTER TABLE "account_affinity" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "account_affinity" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "api_key_last_used_ping" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "api_key_last_used_ping" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "api_key_rate_window" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "api_key_rate_window" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "api_key_validation_cache" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "api_key_validation_cache" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "model_saturation" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "model_saturation" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_credits" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_credits" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_fallback_state" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_fallback_state" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_performance_sample" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_performance_sample" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_quota_snapshot" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_quota_snapshot" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_refresh_failures" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_refresh_failures" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_refresh_lock" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_refresh_lock" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "provider_signature_cache" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "provider_signature_cache" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "quota_cache" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "quota_cache" SET (fillfactor = 70);--> statement-breakpoint
ALTER TABLE "user_disabled_models_cache" SET UNLOGGED;--> statement-breakpoint
ALTER TABLE "user_disabled_models_cache" SET (fillfactor = 70);
