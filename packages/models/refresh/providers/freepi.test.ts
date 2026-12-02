import { expect, test } from "bun:test";
import { Effect } from "effect";

import { freepiSource } from "@opendum/models/refresh/providers/freepi";
import type { SourceContext } from "@opendum/models/refresh/sources/types";

const CONTEXT: SourceContext = {
  modelsDir: "packages/models/data",
  repoRoot: ".",
  flags: { dryRun: true, verbose: false, summaryPath: null },
};

const CATALOG = {
  models: [
    { id: "particle", display_name: "Particle-1", access: "free_unlimited", free: true, note: null },
    { id: "glm-5.3-flash", display_name: "GLM 5.3 Flash", access: "free", free: false, note: null },
    { id: "deepseek-v4-pro", display_name: "DeepSeek V4 Pro", access: "premium_only", free: false, note: null },
    { id: "uncensored-1.2", display_name: "Uncensored 1.2", access: "free", free: false, section: "defense" },
    { id: "gone-1", display_name: "Gone", access: "free", free: false, unavailable: true },
  ],
};

async function withFetch<T>(stub: (url: string) => Response, run: () => Promise<T>): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string) => stub(url)) as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = original;
  });
}

test("freepi source keeps free models and drops premium, defense and unavailable entries", async () => {
  const result = await withFetch(
    () => new Response(JSON.stringify(CATALOG), { status: 200 }),
    () => Effect.runPromise(freepiSource.fetch(CONTEXT))
  );

  expect([...result.models.keys()]).toEqual(["glm-5.3-flash", "particle"]);
  expect(result.providerConfig?.get("particle")).toEqual({
    contextWindow: 420000,
    maxOutputTokens: 32768,
    free: true,
  });
  expect(result.providerConfig?.get("glm-5.3-flash")).toEqual({
    contextWindow: 420000,
    maxOutputTokens: 32768,
  });
  expect(result.managedKeys).toEqual(["contextWindow", "maxOutputTokens", "free"]);
});

test("freepi source fails on an empty catalog", async () => {
  const failure = await withFetch(
    () => new Response(JSON.stringify({ models: [] }), { status: 200 }),
    () =>
      Effect.runPromise(
        freepiSource.fetch(CONTEXT).pipe(
          Effect.map(() => null),
          Effect.catch((cause) => Effect.succeed(cause))
        )
      )
  );

  expect(failure?.provider).toBe("freepi");
  expect(failure?.message).toContain("unexpected FreePi model catalog payload");
});
