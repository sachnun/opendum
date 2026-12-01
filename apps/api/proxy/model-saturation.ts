import { Effect, Result } from "effect";
import { saturationGet, saturationHold, saturationClear } from "@opendum/database/queries/runtime";
import { Coerce, Safe } from "@opendum/api/proxy/helpers";

const SATURATION_CODE = 14003;
const SATURATION_MARKERS = ["model busy", "saturated", "模型繁忙", "請求量已飽和", "请求量已饱和"];
const MAX_STRIKES = 8;

export const BASE_DELAY_MS = 1200;
export const MAX_DELAY_MS = 30_000;
export const MAX_WAIT_MS = 5000;
export const SATURATION_MAX_RETRIES = 2;

export function isSaturated(status: number, body: string): boolean {
  const parsed = Safe.json(body.trim());
  if (Result.isSuccess(parsed)) {
    const payload = parsed.success;
    if (payload !== null && typeof payload === "object" && !Array.isArray(payload)) {
      const record = payload as Record<string, unknown>;
      if (record.code === SATURATION_CODE) return true;
      const text = `${Coerce.string(record.msg)} ${Coerce.string(record.message)} ${displayText(record.displayMsg)}`.toLowerCase();
      if (SATURATION_MARKERS.some((marker) => text.includes(marker))) return true;
    }
  }
  if (status !== 429 && status !== 503) return false;
  const lowered = body.toLowerCase();
  return SATURATION_MARKERS.some((marker) => lowered.includes(marker));
}

function displayText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === null || typeof value !== "object" || Array.isArray(value)) return "";
  return Object.values(value as Record<string, unknown>)
    .filter((entry): entry is string => typeof entry === "string")
    .join(" ");
}

export type ModelSaturationOptions = {
  baseDelayMs?: number;
  maxDelayMs?: number;
  random?: () => number;
};

export class ModelSaturation {
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly random: () => number;

  constructor(options: ModelSaturationOptions = {}) {
    this.baseDelayMs = Math.max(1, options.baseDelayMs ?? BASE_DELAY_MS);
    this.maxDelayMs = Math.max(this.baseDelayMs, options.maxDelayMs ?? MAX_DELAY_MS);
    this.random = options.random ?? Math.random;
  }

  remaining(provider: string, model: string): Effect.Effect<number> {
    return Effect.map(saturationGet(provider, model), (row) =>
      row && row.remainingMs > 0 ? row.remainingMs : 0
    );
  }

  hold(provider: string, model: string): Effect.Effect<number> {
    return Effect.gen({ self: this }, function* () {
      const current = yield* saturationGet(provider, model);
      const expired = current === null || current.remainingMs <= 0;
      const count = expired ? 1 : current.strikes + 1;
      const exponent = Math.min(Math.max(count - 1, 0), MAX_STRIKES);
      const raw = Math.min(this.baseDelayMs * 2 ** exponent, this.maxDelayMs);
      const delayMs = Math.min(this.maxDelayMs, Math.max(1, Math.trunc(raw * (1 + this.random() * 0.25))));
      yield* saturationHold({ provider, model, delayMs, maxStrikes: MAX_STRIKES });
      return delayMs;
    });
  }

  clear(provider: string, model: string): Effect.Effect<void> {
    return saturationClear(provider, model);
  }
}
