import { Effect } from "effect";
import type { AuthService } from "@opendum/auth";
import type { DatabaseFailure } from "@opendum/database";
import type { Registry } from "@opendum/models/runtime";

export type ModelIdentity = {
  userId: string;
  accessMode: string;
  accessList: string[];
  roamingEnabled: boolean;
};

export type ModelListingContext = {
  models: Pick<Registry, "openAiModels" | "resolveAlias">;
  auth: Pick<AuthService, "disabledModels" | "availability" | "usable" | "usableShared" | "list">;
};

export function listVisibleModels(
  context: ModelListingContext,
  identity: ModelIdentity
): Effect.Effect<Array<Record<string, unknown>>, DatabaseFailure> {
  return Effect.gen(function* () {
    const allModels = context.models.openAiModels();
    if (!identity.userId) return allModels;

    const keyModelSet = new Set<string>();
    for (const model of identity.accessList) keyModelSet.add(context.models.resolveAlias(model));

    const disabledSet = yield* context.auth.disabledModels(identity.userId);
    const availability = yield* context.auth.availability(identity.userId, identity.roamingEnabled);

    const enabled: Array<Record<string, unknown>> = [];
    const pushed = new Set<string>();
    const push = (item: Record<string, unknown>, id: string) => {
      if (pushed.has(id)) return;
      pushed.add(id);
      enabled.push(item);
    };
    const pushQualified = (item: Record<string, unknown>, canonical: string, providers: string[]) => {
      if (canonical.includes("/")) return;
      for (const provider of providers) push({ ...item, id: `${provider}/${canonical}` }, `${provider}/${canonical}`);
    };

    for (const item of allModels) {
      const id = typeof item.id === "string" ? item.id : "";
      const canonical = context.models.resolveAlias(id);
      if (disabledSet.has(canonical)) continue;
      const usable =
        context.auth.usable(canonical, availability) ||
        (identity.roamingEnabled && context.auth.usableShared(canonical, availability));
      if (!usable) continue;
      const providers = Array.isArray(item.providers) ? (item.providers as string[]) : [];
      if (identity.accessMode === "whitelist") {
        if (keyModelSet.has(canonical)) push(item, canonical);
        pushQualified(
          item,
          canonical,
          providers.filter((provider) => keyModelSet.has(`${provider}/${canonical}`))
        );
        continue;
      }
      if (identity.accessMode === "blacklist") {
        if (keyModelSet.has(canonical)) continue;
        const remaining = providers.filter((provider) => !keyModelSet.has(`${provider}/${canonical}`));
        const filtered = remaining.length === providers.length ? item : { ...item, providers: remaining };
        push(filtered, canonical);
        pushQualified(filtered, canonical, remaining);
        continue;
      }
      push(item, canonical);
      pushQualified(item, canonical, providers);
    }

    const customModels = yield* context.auth.list(identity.userId);
    for (const item of customModels) {
      const id = typeof item.id === "string" ? item.id : "";
      const canonical = context.models.resolveAlias(id);
      if (disabledSet.has(id) || disabledSet.has(canonical)) continue;
      let slug = id;
      const index = slug.indexOf("/");
      if (index > 0) slug = slug.slice(0, index);
      if (!availability.accountCountByProvider.has(slug)) continue;
      if (identity.accessMode === "whitelist" && !keyModelSet.has(id)) continue;
      if (identity.accessMode === "blacklist" && keyModelSet.has(id)) continue;
      enabled.push(item);
    }

    return enabled;
  });
}
