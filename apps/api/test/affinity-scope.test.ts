import { describe, expect, it, mock } from "bun:test";
import { Effect } from "effect";
import type { ProviderAccount, ProviderRegistry } from "@opendum/providers";
import type { Registry } from "@opendum/models/runtime";
import type { Health } from "@opendum/api/proxy/health";
import type { ProviderPerformance } from "@opendum/api/proxy/provider-performance";
import { AccountAffinity, OWN_ACCOUNT_SCOPE, SHARED_ACCOUNT_SCOPE } from "@opendum/platform/account-affinity";
import { Rotation } from "@opendum/api/proxy/rotation";
import { fakes } from "@opendum/api/test/fakes";
import { raise } from "@opendum/platform/raise";

function memoryAffinity(): { affinity: AccountAffinity } {
  return { affinity: new AccountAffinity(["workbuddy"]) };
}

function sharedAccount(extra: Partial<ProviderAccount> = {}): ProviderAccount {
  return {
    id: "shared-1",
    userId: "owner",
    provider: "workbuddy",
    status: "active",
    lastUsedAt: null,
    ...extra,
  } as unknown as ProviderAccount;
}

describe("AccountAffinity scopes", () => {
  it("keeps own and shared affinities apart", async () => {
    const { affinity } = memoryAffinity();

    await Effect.runPromise(affinity.store("user-1", "own-1", OWN_ACCOUNT_SCOPE));
    await Effect.runPromise(affinity.store("user-1", "shared-1", SHARED_ACCOUNT_SCOPE));

    expect(await Effect.runPromise(affinity.lookup("user-1", OWN_ACCOUNT_SCOPE))).toBe("own-1");
    expect(await Effect.runPromise(affinity.lookup("user-1", SHARED_ACCOUNT_SCOPE))).toBe("shared-1");
  });

  it("keeps scopes independent for repeated lookups", async () => {
    const { affinity } = memoryAffinity();
    await Effect.runPromise(affinity.store("user-9", "own-9", OWN_ACCOUNT_SCOPE));
    expect(await Effect.runPromise(affinity.lookup("user-9", SHARED_ACCOUNT_SCOPE))).toBe("");
  });

  it("degrades to an empty affinity for an unknown user", async () => {
    const affinity = memoryAffinity().affinity;
    const user = `unknown-${crypto.randomUUID()}`;

    expect(await Effect.runPromise(affinity.lookup(user, OWN_ACCOUNT_SCOPE))).toBe("");
  });
});

describe("Rotation shared affinity", () => {
  function rotation(affinity: AccountAffinity, accounts: ProviderAccount[], health: Partial<Health>): Rotation {
    const repositories = fakes();
    repositories.accounts.sharedAccounts = mock(() => Effect.succeed(accounts as never));
    repositories.accounts.disabledIds = mock(() => Effect.succeed([]));
    return new Rotation({
      accounts: repositories.accounts,
      modelHealth: repositories.health,
      customProviders: repositories.customProviders,
      models: {
        providers: () => ["workbuddy"],
        lookupKeys: () => [],
        resolveAlias: (model: string) => model,
        rule: () => null,
      } as unknown as Registry,
      providers: { isAuthless: () => false } as unknown as ProviderRegistry,
      health: health as Health,
      performance: { scoresForModel: () => Effect.succeed(new Map()) } as unknown as ProviderPerformance,
      affinity,
    });
  }

  it("prefers the sticky shared account over the least recently used one", async () => {
    const { affinity } = memoryAffinity();
    const stickyUser = `sticky-${crypto.randomUUID()}`;
    await Effect.runPromise(affinity.store(stickyUser, "shared-2", SHARED_ACCOUNT_SCOPE));
    const seen: string[] = [];
    const engine = rotation(
      affinity,
      [sharedAccount({ id: "shared-1" }), sharedAccount({ id: "shared-2" })],
      {
        refresh: () => Effect.succeed(false),
        bumpRequest: (id: string) => seen.push(id),
      }
    );

    const selection = await Effect.runPromise(
      engine.nextAccount(
        { userId: stickyUser, accountAccessMode: "all", accountAccessList: [] } as never,
        { model: "m", provider: null } as never,
        [],
        [],
        [],
        true
      )
    );

    expect(selection.account?.id).toBe("shared-2");
    expect(seen).toEqual(["shared-2"]);
  });

  it("stores the shared account after a successful pick", async () => {
    const { affinity } = memoryAffinity();
    const pickedUser = `picked-${crypto.randomUUID()}`;
    const engine = rotation(affinity, [sharedAccount({ id: "shared-7" })], {
      refresh: () => Effect.succeed(false),
      bumpRequest: () => undefined,
    });

    await Effect.runPromise(
      engine.nextAccount(
        { userId: pickedUser, accountAccessMode: "all", accountAccessList: [] } as never,
        { model: "m", provider: null } as never,
        [],
        [],
        [],
        true
      )
    );

    expect(await Effect.runPromise(affinity.lookup(pickedUser, SHARED_ACCOUNT_SCOPE))).toBe("shared-7");
    expect(await Effect.runPromise(affinity.lookup(pickedUser, OWN_ACCOUNT_SCOPE))).toBe("");
  });

  it("moves on when the sticky shared account is cooling down", async () => {
    const { affinity } = memoryAffinity();
    const coolingUser = `cooling-${crypto.randomUUID()}`;
    await Effect.runPromise(affinity.store(coolingUser, "shared-1", SHARED_ACCOUNT_SCOPE));
    const engine = rotation(
      affinity,
      [sharedAccount({ id: "shared-1" }), sharedAccount({ id: "shared-2" })],
      {
        refresh: (id: string) => Effect.succeed(id === "shared-1"),
        bumpRequest: () => undefined,
      }
    );

    const selection = await Effect.runPromise(
      engine.nextAccount(
        { userId: coolingUser, accountAccessMode: "all", accountAccessList: [] } as never,
        { model: "m", provider: null } as never,
        [],
        [],
        [],
        true
      )
    );

    expect(selection.account?.id).toBe("shared-2");
    expect(await Effect.runPromise(affinity.lookup(coolingUser, SHARED_ACCOUNT_SCOPE))).toBe("shared-2");
  });
});
