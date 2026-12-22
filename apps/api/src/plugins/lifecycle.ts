import type { HyperPlugin } from "@hyper/core";
import { Effect } from "effect";
import { disposeContext } from "@opendum/api/context";
import { pendingCount, settleTasks } from "@opendum/api/proxy/pending";

const DRAIN_TIMEOUT_MS = 4_000;

export function warmup(): void {
  if (!process.env.DATABASE_URL) return;

  Effect.runFork(
    Effect.gen(function* () {
      const startedAt = performance.now();
      const { registry } = yield* Effect.promise(() => import("@opendum/api/web/lib/proxy/models"));
      const { proxyContext } = yield* Effect.promise(() => import("@opendum/api/context"));
      yield* Effect.tryPromise({ try: () => proxyContext(), catch: (cause) => cause });
      yield* Effect.log(
        `[api] warmup ready with ${registry.allModels().length} models in ${Math.round(performance.now() - startedAt)}ms`
      );
    }).pipe(
      Effect.catchCause((cause) =>
        Effect.logError("[api] warmup failed").pipe(Effect.annotateLogs({ cause: String(cause) }))
      )
    )
  );
}

async function runShutdown(): Promise<void> {
  const drained = await settleTasks(DRAIN_TIMEOUT_MS);
  if (!drained) {
    console.error(`[api] shutdown drain timed out with ${pendingCount()} task(s) pending`);
  }
  await disposeContext();
}

type ShutdownState = { promise?: Promise<void> };

const shutdownState: ShutdownState = {};

export function shutdown(): Promise<void> {
  shutdownState.promise ??= runShutdown();
  return shutdownState.promise;
}

async function shutdownAndExit(): Promise<void> {
  await shutdown();
  process.exit(0);
}

export function installShutdownHandlers(): void {
  const stop = (): void => {
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    void shutdownAndExit();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

export const lifecyclePlugin: HyperPlugin = {
  name: "opendum-lifecycle",
  dispose: shutdown,
};
