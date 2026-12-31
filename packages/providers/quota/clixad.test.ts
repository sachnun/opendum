import { describe, expect, it } from "bun:test";
import { Effect } from "effect";

import { clixadQuota } from "@opendum/providers/quota/fetchers/clixad";
import type { QuotaAccount, QuotaContext } from "@opendum/providers/quota/types";

const WALLET = {
  balance: 0,
  free_tier: {
    models: ["claude-haiku-5.5", "deepseek-v4.1-flash", "gemini-3.5-flash-lite", "gemini-3.8-flash"],
    daily_credits: 300000,
    extra_credits: 200,
    extra_until_tomorrow: 200,
    credits_left: 287845,
    turns_left: { "deepseek-v4.1-flash": 492 },
    call_output_tokens: 1500,
    recommended: "deepseek-v4.1-flash",
  },
  premium: { unlocked: false, credits: 0 },
  spendable: { budget: 0, premium: 0, budget_after_reset: 0 },
};

const account: QuotaAccount = {
  id: "acc-1",
  userId: "user-1",
  provider: "clixad",
  accessToken: "token-1",
};

function context(
  body: unknown,
  options: { status?: number; captured?: { url?: string; headers?: Headers } } = {}
): QuotaContext {
  return {
    fetch: async (url, init) => {
      if (options.captured) {
        options.captured.url = url;
        options.captured.headers = init?.headers instanceof Headers ? init.headers : new Headers(init?.headers);
      }
      return new Response(JSON.stringify(body), {
        status: options.status ?? 200,
        headers: { "content-type": "application/json" },
      });
    },
    journal: null,
    decrypt: (value) => value,
    getCredentials: async () => "token-1",
  };
}

describe("clixad quota", () => {
  it("reads the wallet with the terminal ad surface headers", async () => {
    const captured: { url?: string; headers?: Headers } = {};
    const result = await Effect.runPromise(
      clixadQuota(context(WALLET, { captured }), account, "token-1", true)
    );

    expect(captured.url).toBe("https://clixad.onrender.com/v1/wallet?premium=1");
    expect(captured.headers?.get("Authorization")).toBe("Bearer token-1");
    expect(captured.headers?.get("Accept")).toBe("application/json");
    expect(captured.headers?.get("X-Clixad-Client")).toBe("cli/0.0.1-beta.59");
    expect(captured.headers?.get("X-Clixad-Ad-Surface")).toBe("terminal");
    expect(result.status).toBe("success");
    expect(result.groups.map((group) => group.name)).toEqual(["daily-credits", "extra-credits"]);
    const [daily, extra] = result.groups;
    expect(daily?.remainingFraction).toBeCloseTo(287845 / 300000, 5);
    expect(daily?.remainingLabel).toBe("287845 / 300000 credits");
    expect(daily?.usedRequests).toBe(12155);
    expect(extra?.remainingLabel).toBe("200 credits");
  });

  it("reports paid balance and premium credits when present", async () => {
    const result = await Effect.runPromise(
      clixadQuota(
        context({
          balance: 1250.5,
          free_tier: { daily_credits: 0, credits_left: 0 },
          premium: { unlocked: true, credits: 25 },
        }),
        account,
        "token-1",
        true
      )
    );
    expect(result.status).toBe("success");
    expect(result.groups.map((group) => group.name)).toEqual(["credits", "premium-credits"]);
    expect(result.groups[0]?.remainingLabel).toBe("1250.50 credits");
    expect(result.groups[1]?.remainingLabel).toBe("25 credits");
  });

  it("shows an unlocked premium tier even with no premium credits", async () => {
    const result = await Effect.runPromise(
      clixadQuota(
        context({ balance: 0, premium: { unlocked: true, credits: 0 } }),
        account,
        "token-1",
        true
      )
    );
    expect(result.status).toBe("success");
    expect(result.groups.map((group) => [group.name, group.remainingLabel])).toEqual([
      ["premium-credits", "Unlocked"],
    ]);
  });

  it("requires a token and marks rejected sessions as expired", async () => {
    const missing = await Effect.runPromise(clixadQuota(context({}), account, " ", true));
    expect(missing.status).toBe("expired");

    const expired = await Effect.runPromise(
      clixadQuota(context({ error: "invalid token" }, { status: 401 }), account, "token-1", true)
    );
    expect(expired.status).toBe("expired");
    expect(expired.groups).toEqual([]);
  });

  it("returns an error when the wallet carries no usable balance", async () => {
    const result = await Effect.runPromise(clixadQuota(context({ balance: 0 }), account, "token-1", true));
    expect(result.status).toBe("error");
  });
});
