import { Effect } from "effect";
import type { RateLimitRule } from "@opendum/auth";
import type { Registry } from "@opendum/models/runtime";
import { rateWindowIncrement, rateWindowCurrents } from "@opendum/database/queries/runtime";

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
  exceededWindow: string;
  limit: number;
  current: number;
};

type LimitSpec = { window: string; limit: number; label: string; seconds: number };

const ALLOWED_RESULT: RateLimitResult = {
  allowed: true,
  retryAfterSeconds: 0,
  exceededWindow: "",
  limit: 0,
  current: 0,
};

export const checkAndIncrement = Effect.fn("ratelimit.checkAndIncrement")(function* (
  registry: Registry,
  apiKeyId: string,
  model: string,
  alias: string,
  rules: RateLimitRule[]
) {
  return yield* incrementInner(registry, apiKeyId, model, alias, rules).pipe(
    Effect.catchCause(() => Effect.succeed(ALLOWED_RESULT))
  );
});

const incrementInner = Effect.fnUntraced(function* (
  registry: Registry,
  apiKeyId: string,
  model: string,
  alias: string,
  rules: RateLimitRule[]
) {
  const rule = matchRule(registry, model, alias, rules);
  if (!rule) return ALLOWED_RESULT;

  const limits: LimitSpec[] = [];
  if (rule.perMinute != null) limits.push({ window: "min", limit: rule.perMinute, label: "minute", seconds: 60 });
  if (rule.perHour != null) limits.push({ window: "hour", limit: rule.perHour, label: "hour", seconds: 3600 });
  if (rule.perDay != null) limits.push({ window: "day", limit: rule.perDay, label: "day", seconds: 86400 });
  if (limits.length === 0) return ALLOWED_RESULT;

  const currents = yield* rateWindowCurrents(
    limits.map((limit) => ({ apiKeyId, target: rule.target, window: limit.window, seconds: limit.seconds }))
  );

  for (const [index, limit] of limits.entries()) {
    const current = currents.get(`${apiKeyId}:${rule.target}:${limit.window}`) ?? 0;
    if (current >= limit.limit) {
      const nowSeconds = yield* Effect.map(Effect.clockWith((clock) => clock.currentTimeMillis), (ms) =>
        Math.floor(ms / 1000)
      );
      const bucket = windowBucket(limit.seconds, nowSeconds);
      const retryAfter = Math.max(1, Math.trunc(bucket + limit.seconds - nowSeconds));
      return {
        allowed: false,
        retryAfterSeconds: retryAfter,
        exceededWindow: limit.label,
        limit: limit.limit,
        current,
      } satisfies RateLimitResult;
    }
  }

  for (const limit of limits) {
    const outcome = yield* rateWindowIncrement({
      apiKeyId,
      target: rule.target,
      window: limit.window,
      limit: limit.limit,
      seconds: limit.seconds,
    });
    if (outcome === null) return ALLOWED_RESULT;
    if (!outcome.allowed) {
      const nowSeconds = yield* Effect.map(Effect.clockWith((clock) => clock.currentTimeMillis), (ms) =>
        Math.floor(ms / 1000)
      );
      const bucket = windowBucket(limit.seconds, nowSeconds);
      const retryAfter = Math.max(1, Math.trunc(bucket + limit.seconds - nowSeconds));
      return {
        allowed: false,
        retryAfterSeconds: retryAfter,
        exceededWindow: limit.label,
        limit: limit.limit,
        current: outcome.current,
      } satisfies RateLimitResult;
    }
  }
  return ALLOWED_RESULT;
});

export function matchRule(
  registry: Registry,
  model: string,
  alias: string,
  rules: RateLimitRule[]
): RateLimitRule | null {
  for (const rule of rules) {
    if (rule.targetType !== "model") continue;
    if (rule.target === model || (alias !== "" && rule.target === alias)) return rule;
  }
  let family = registry.modelFamily(model);
  if (!family && alias) family = registry.modelFamily(alias);
  if (family) {
    for (const rule of rules) {
      if (rule.targetType === "family" && rule.target === family) return rule;
    }
  }
  return null;
}

export function windowBucket(windowSeconds: number, nowSeconds = Math.floor(Date.now() / 1000)): number {
  return nowSeconds - (nowSeconds % windowSeconds);
}
