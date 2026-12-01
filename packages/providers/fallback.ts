import { Effect } from "effect";
import {
  fallbackClear,
  fallbackSticky,
  fallbackStrike,
} from "@opendum/database/queries/runtime";

export const STICKY_TTL_SECONDS = 10 * 60;
export const STRIKE_WINDOW_SECONDS = 5 * 60;
export const STRIKE_LIMIT = 2;

export type EndpointPoster = (url: string) => Effect.Effect<Response, unknown>;

export interface FallbackState {
  sticky(provider: string): Effect.Effect<boolean>;
  recordStrike(provider: string): Effect.Effect<void>;
  clear(provider: string): Effect.Effect<void>;
}

export class NoFallbackState implements FallbackState {
  sticky(): Effect.Effect<boolean> {
    return Effect.succeed(false);
  }

  recordStrike(): Effect.Effect<void> {
    return Effect.void;
  }

  clear(): Effect.Effect<void> {
    return Effect.void;
  }
}

export class PostgresFallbackRouter implements FallbackState {
  sticky(provider: string): Effect.Effect<boolean> {
    if (!provider) return Effect.succeed(false);
    return fallbackSticky(provider);
  }

  recordStrike(provider: string): Effect.Effect<void> {
    if (!provider) return Effect.void;
    return fallbackStrike(provider, {
      strikeLimit: STRIKE_LIMIT,
      strikeWindowSeconds: STRIKE_WINDOW_SECONDS,
      stickySeconds: STICKY_TTL_SECONDS,
    });
  }

  clear(provider: string): Effect.Effect<void> {
    if (!provider) return Effect.void;
    return fallbackClear(provider);
  }
}

export class FallbackPolicy {
  readonly state: FallbackState;

  constructor(state: FallbackState | null) {
    this.state = state ?? new NoFallbackState();
  }

  static triggers(status: number): boolean {
    return status === 403 || status === 429;
  }

  sticky(provider: string): Effect.Effect<boolean> {
    return this.state.sticky(provider);
  }

  recordStrike(provider: string): Effect.Effect<void> {
    return this.state.recordStrike(provider);
  }

  clear(provider: string): Effect.Effect<void> {
    return this.state.clear(provider);
  }

  primary<A extends { status: number }>(
    provider: string,
    run: Effect.Effect<A, unknown>
  ): Effect.Effect<A, unknown> {
    return run.pipe(
      Effect.tap((resp) =>
        resp.status >= 200 && resp.status < 300 ? this.state.clear(provider) : Effect.void
      )
    );
  }

  post(
    provider: string,
    primary: string,
    fallback: string,
    post: EndpointPoster
  ): Effect.Effect<Response, unknown> {
    if (!fallback) return post(primary);

    return Effect.gen({ self: this }, function* () {
      if (yield* this.sticky(provider)) {
        const resp = yield* post(fallback);
        if (!FallbackPolicy.triggers(resp.status)) return resp;
        yield* Effect.promise(async () => {
        await resp.body?.cancel();
      });
        return yield* this.primary(provider, post(primary));
      }

      const resp = yield* this.primary(provider, post(primary));
      if (!FallbackPolicy.triggers(resp.status)) return resp;
      yield* Effect.promise(async () => {
        await resp.body?.cancel();
      });
      yield* this.recordStrike(provider);
      return yield* post(fallback);
    });
  }
}
