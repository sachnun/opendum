import { describe, expect, it } from "bun:test";
import { Effect } from "effect";
import type { ModelIdentity, ModelListingContext } from "@opendum/api/handlers/model-listing";

const { listVisibleModels } = await import("@opendum/api/handlers/model-listing");

type Item = Record<string, unknown>;

type AuthOverrides = {
  disabled?: Set<string>;
  customModels?: Item[];
  accountCounts?: Map<string, number>;
};

function buildContext(models: Item[], overrides: AuthOverrides = {}): ModelListingContext {
  const auth = {
    disabledModels: () => Effect.succeed(overrides.disabled ?? new Set<string>()),
    availability: () => Effect.succeed({ accountCountByProvider: overrides.accountCounts ?? new Map<string, number>() }),
    usable: () => true,
    usableShared: () => false,
    list: () => Effect.succeed(overrides.customModels ?? []),
  };
  return {
    models: {
      openAiModels: () => models,
      resolveAlias: (model: string) => model,
    },
    auth: auth as unknown as ModelListingContext["auth"],
  };
}

const identity: ModelIdentity = { userId: "user-1", accessMode: "all", accessList: [], roamingEnabled: false };

const catalog: Item[] = [
  { id: "glm-5.3-flash", object: "model", providers: ["workbuddy", "other"] },
  { id: "gpt-5", object: "model", providers: ["openai"] },
];

async function ids(listing: ModelListingContext, id: ModelIdentity): Promise<string[]> {
  const items = await Effect.runPromise(listVisibleModels(listing, id));
  return items.map((item) => item.id).filter((value): value is string => typeof value === "string");
}

describe("listVisibleModels", () => {
  it("emits provider-qualified entries alongside canonical ids", async () => {
    expect(await ids(buildContext(catalog), identity)).toEqual([
      "glm-5.3-flash",
      "workbuddy/glm-5.3-flash",
      "other/glm-5.3-flash",
      "gpt-5",
      "openai/gpt-5",
    ]);
  });

  it("keeps qualified entries for whitelist matches only", async () => {
    const whitelist: ModelIdentity = { ...identity, accessMode: "whitelist", accessList: ["workbuddy/glm-5.3-flash"] };
    expect(await ids(buildContext(catalog), whitelist)).toEqual(["workbuddy/glm-5.3-flash"]);
  });

  it("drops blacklisted providers from qualified entries", async () => {
    const blacklist: ModelIdentity = { ...identity, accessMode: "blacklist", accessList: ["other/glm-5.3-flash"] };
    expect(await ids(buildContext(catalog), blacklist)).toEqual([
      "glm-5.3-flash",
      "workbuddy/glm-5.3-flash",
      "gpt-5",
      "openai/gpt-5",
    ]);
  });

  it("hides disabled models entirely", async () => {
    const listing = buildContext(catalog, { disabled: new Set(["glm-5.3-flash"]) });
    expect(await ids(listing, identity)).toEqual(["gpt-5", "openai/gpt-5"]);
  });

  it("appends custom provider models unchanged", async () => {
    const listing = buildContext(catalog, {
      customModels: [{ id: "workbuddy/custom-model", object: "model", owned_by: "custom:workbuddy" }],
      accountCounts: new Map([["workbuddy", 1]]),
    });
    expect(await ids(listing, identity)).toContain("workbuddy/custom-model");
  });
});
