import { expect, test } from "bun:test";
import { Effect } from "effect";

import { clixadSource } from "@opendum/models/refresh/providers/clixad";
import type { SourceContext } from "@opendum/models/refresh/sources/types";

const CONTEXT: SourceContext = {
  modelsDir: "packages/models/data",
  repoRoot: ".",
  flags: { dryRun: true, verbose: false, summaryPath: null },
};

const CATALOG = {
  data: [
    { id: "deepseek-v4.1-flash", free: true, context_window: 1048576 },
    { id: "gemini-3.8-flash", free: true, context_window: 1048576 },
    { id: "claude-haiku-5.5", free: true, context_window: 24000 },
    { id: "claude-sonnet-5.5", free: false, context_window: 1000000 },
    { id: "gpt-5-nano", access: "budget", context_window: 400000 },
  ],
};

async function withFetch<T>(
  stub: (url: string, init?: RequestInit) => Response,
  run: () => Promise<T>
): Promise<T> {
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => stub(url, init)) as typeof fetch;
  return run().finally(() => {
    globalThis.fetch = original;
  });
}

test("clixad source selects free models and maps their catalog limits", async () => {
  let url = "";
  let headers = new Headers();
  const result = await withFetch(
    (requested, init) => {
      url = requested;
      headers = new Headers(init?.headers);
      return new Response(JSON.stringify(CATALOG), { status: 200 });
    },
    () => Effect.runPromise(clixadSource.fetch(CONTEXT))
  );

  expect(url).toBe("https://clixad.onrender.com/v1/models");
  expect(headers.get("Accept")).toBe("application/json");
  expect(headers.get("X-Clixad-Client")).toBe("cli/0.0.1-beta.59");
  expect(headers.get("X-Clixad-Ad-Surface")).toBe("terminal");
  expect([...result.models.keys()]).toEqual(["claude-haiku-5-5", "deepseek-v4.1-flash", "gemini-3.8-flash"]);
  expect(result.providerConfig?.get("claude-haiku-5-5")).toEqual({
    contextWindow: 24000,
    maxOutputTokens: 32768,
    free: true,
  });
  expect(result.providerConfig?.get("deepseek-v4.1-flash")).toEqual({
    contextWindow: 1048576,
    maxOutputTokens: 32768,
    free: true,
  });
  expect(result.managedKeys).toEqual(["contextWindow", "maxOutputTokens", "free"]);
});

test("clixad source falls back to the full catalog without free flags", async () => {
  const result = await withFetch(
    () =>
      new Response(
        JSON.stringify({
          data: [
            { id: "claude-haiku-5.5", free: false, context_window: 24000 },
            { id: "deepseek-v4.1-flash", context_window: 1048576 },
          ],
        }),
        { status: 200 }
      ),
    () => Effect.runPromise(clixadSource.fetch(CONTEXT))
  );

  expect([...result.models.keys()]).toEqual(["claude-haiku-5-5", "deepseek-v4.1-flash"]);
  expect(result.providerConfig?.get("claude-haiku-5-5")).toEqual({
    contextWindow: 24000,
    maxOutputTokens: 32768,
  });
  expect(result.providerConfig?.get("deepseek-v4.1-flash")).toEqual({
    contextWindow: 1048576,
    maxOutputTokens: 32768,
  });
});

test("clixad source fails on an empty catalog", async () => {
  const failure = await withFetch(
    () => new Response(JSON.stringify({ data: [] }), { status: 200 }),
    () =>
      Effect.runPromise(
        clixadSource.fetch(CONTEXT).pipe(
          Effect.map(() => null),
          Effect.catch((cause) => Effect.succeed(cause))
        )
      )
  );

  expect(failure?.provider).toBe("clixad");
  expect(failure?.message).toContain("unexpected Clixad model catalog payload");
});
