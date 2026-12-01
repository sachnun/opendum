import { Effect } from "effect";
import {
  performanceGetAll,
  performanceSet,
  type PerformanceMetrics,
} from "@opendum/database/queries/runtime";
import { Cache, Duration, Result } from "effect";
import { Safe } from "@opendum/api/proxy/helpers";

export type ProviderPerformanceConfig = {
  sampleTtlSeconds: number;
  cacheTtlSeconds: number;
  ewmaAlpha: number;
  latencyWeight: number;
  speedWeight: number;
  bufferRatio: number;
  explorationRate: number;
};

export const DEFAULT_CONFIG: ProviderPerformanceConfig = {
  sampleTtlSeconds: 300,
  cacheTtlSeconds: 10,
  ewmaAlpha: 0.3,
  latencyWeight: 1,
  speedWeight: 1,
  bufferRatio: 0.5,
  explorationRate: 0.1,
};

export type ProviderMetrics = {
  ttftMs: number;
  tokenRate: number;
  samples: number;
  updatedAt: number;
};

export type ProviderPerformanceSample = {
  provider: string;
  model: string;
  ttftMs: number;
  outputTokens: number;
  durationMs: number;
};

export type ProviderScore = {
  provider: string;
  score: number;
  ttftMs: number;
  tokenRate: number;
  samples: number;
};

export type ProviderRoutingOptions = {
  scores: Map<string, ProviderScore>;
  bufferRatio: number;
  explorationRate: number;
};

export function tokenRate(ttftMs: number, durationMs: number, outputTokens: number): number {
  const decodeMs = durationMs - ttftMs;
  if (outputTokens <= 0 || decodeMs <= 0) return 0;
  return (outputTokens * 1000) / decodeMs;
}

export function scoreMetrics(metrics: ProviderMetrics, config: ProviderPerformanceConfig): number {
  let weighted = 0;
  let weight = 0;
  if (metrics.ttftMs > 0 && config.latencyWeight > 0) {
    weighted += config.latencyWeight * metrics.ttftMs;
    weight += config.latencyWeight;
  }
  if (metrics.tokenRate > 0 && config.speedWeight > 0) {
    weighted += config.speedWeight * (1000 / metrics.tokenRate);
    weight += config.speedWeight;
  }
  return weight > 0 ? weighted / weight : Number.NaN;
}

export function parseMetrics(raw: string | null | undefined): ProviderMetrics | null {
  if (!raw) return null;
  const parsedJson = Safe.json(raw);
  if (Result.isFailure(parsedJson)) return null;
  const parsedValue = parsedJson.success;
  if (parsedValue === null || typeof parsedValue !== "object") return null;
  const parsed = parsedValue as Partial<ProviderMetrics>;
  const ttftMs = typeof parsed.ttftMs === "number" && Number.isFinite(parsed.ttftMs) ? Math.max(0, parsed.ttftMs) : 0;
  const tokenRate =
    typeof parsed.tokenRate === "number" && Number.isFinite(parsed.tokenRate)
      ? Math.max(0, parsed.tokenRate)
      : 0;
  const samples = typeof parsed.samples === "number" && Number.isFinite(parsed.samples) ? Math.max(0, parsed.samples) : 0;
  const updatedAt = typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : 0;
  if (ttftMs <= 0 && tokenRate <= 0) return null;
  return { ttftMs, tokenRate, samples, updatedAt };
}

export function blendMetrics(previous: ProviderMetrics | null, sample: { ttftMs: number; tokenRate: number }, alpha: number): ProviderMetrics {
  const blend = (prev: number, next: number): number => {
    if (next <= 0) return prev;
    if (prev <= 0) return next;
    return prev * (1 - alpha) + next * alpha;
  };
  return {
    ttftMs: blend(previous?.ttftMs ?? 0, sample.ttftMs),
    tokenRate: blend(previous?.tokenRate ?? 0, sample.tokenRate),
    samples: (previous?.samples ?? 0) + 1,
    updatedAt: Date.now(),
  };
}

export class ProviderPerformance {
  private readonly config: ProviderPerformanceConfig;
  private readonly scoresCache: Cache.Cache<string, Map<string, ProviderScore>>;

  constructor(config: ProviderPerformanceConfig = DEFAULT_CONFIG) {
    this.config = config;
    this.scoresCache = Effect.runSync(
      Cache.make({
        capacity: 1024,
        timeToLive: config.cacheTtlSeconds > 0 ? Duration.seconds(config.cacheTtlSeconds) : Duration.zero,
        lookup: (key: string) => this.loadScores(key),
      })
    );
  }

  routingOptions(scores: Map<string, ProviderScore>): ProviderRoutingOptions {
    return {
      scores,
      bufferRatio: this.config.bufferRatio,
      explorationRate: this.config.explorationRate,
    };
  }

  record(sample: ProviderPerformanceSample): Effect.Effect<void> {
    const ttftMs = Math.max(0, sample.ttftMs);
    const rate = tokenRate(ttftMs, sample.durationMs, sample.outputTokens);
    if (ttftMs <= 0 && rate <= 0) return Effect.void;
    const model = sample.model.trim().toLowerCase();
    return Effect.gen({ self: this }, function* () {
      const rows = yield* performanceGetAll(model);
      const raw = rows[sample.provider];
      const previous = parseMetrics(raw ? JSON.stringify(raw) : null);
      const next = blendMetrics(previous, { ttftMs, tokenRate: rate }, this.config.ewmaAlpha);
      yield* performanceSet(model, sample.provider, next, this.config.sampleTtlSeconds);
      yield* Cache.invalidate(this.scoresCache, model);
    }).pipe(
      Effect.tapError((error) =>
        Effect.logDebug("provider performance sample dropped").pipe(
          Effect.annotateLogs({ error: String(error), provider: sample.provider })
        )
      ),
      Effect.ignore
    );
  }

  scoresForModel(model: string): Effect.Effect<Map<string, ProviderScore>> {
    return Cache.get(this.scoresCache, model.trim().toLowerCase()).pipe(
      Effect.orElseSucceed(() => new Map<string, ProviderScore>())
    );
  }

  private loadScores(key: string): Effect.Effect<Map<string, ProviderScore>> {
    return Effect.gen({ self: this }, function* () {
      const entries = yield* performanceGetAll(key).pipe(Effect.orElseSucceed(() => ({})));
      const scores = new Map<string, ProviderScore>();
      for (const [provider, metrics] of Object.entries(entries ?? {})) {
        scores.set(provider, {
          provider,
          score: scoreMetrics(metrics, this.config),
          ttftMs: metrics.ttftMs,
          tokenRate: metrics.tokenRate,
          samples: metrics.samples,
        });
      }
      return scores;
    });
  }
}
