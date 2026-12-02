import { Effect, Option, Schema } from "effect";
import { raise } from "@opendum/models/refresh/sources/raise";
import { idMap } from "@opendum/models/model-store";
import { fetchDecoded } from "@opendum/models/sync/http";
import { standardKey } from "@opendum/models/refresh/sources/keys";
import { sourceOf, type ModelSource, type SourceResult } from "@opendum/models/refresh/sources/types";
import { compareText } from "@opendum/models/compare";

const CATALOG_URL = "https://api.freepi.ai/client-version";
const PREMIUM_NOTE = "premium credits";
const MAX_OUTPUT_TOKENS = 32768;
const DEFAULT_CONTEXT_WINDOW = 262144;
const DEEPSEEK_CONTEXT_WINDOW = 420000;
const CONTEXT_WINDOWS: Readonly<Record<string, number>> = {
  particle: 420000,
  "deepseek-v4-flash": 420000,
  "deepseek-v4-pro": 420000,
  "glm-5.3-flash": 420000,
  "hy4-flash": 420000,
  "ling-3.1-flash": 420000,
  "solar-mini-4": 420000,
  fusion: 420000,
  "🧨 fusion": 420000,
  "ling-3.0-tiny": 262144,
  "ling-3.0-flash": 262144,
  "qwen3.5-35b-darkbloom": 262144,
  "gpt-oss-20b": 131072,
  "qwen3.7-flash": 185000,
  "gpt-6.2-astra": 195000,
  "deepseek-v4.1-flash-1017-ultrafast": 200000,
  "deepseek-v4.1-flash-600tps": 200000,
  "abliterated-large-v2": 200000,
};

const contextWindowFor = (modelId: string): number => {
  const id = modelId.slice(modelId.lastIndexOf("/") + 1);
  if (id in CONTEXT_WINDOWS) return CONTEXT_WINDOWS[id] as number;
  if (id.startsWith("deepseek-v4.1-flash") || id.startsWith("deepseek-v4-flash")) {
    return DEEPSEEK_CONTEXT_WINDOW;
  }
  return DEFAULT_CONTEXT_WINDOW;
};

const Model = Schema.Struct({
  id: Schema.String,
  access: Schema.optional(Schema.NullOr(Schema.String)),
  free: Schema.optional(Schema.NullOr(Schema.Boolean)),
  section: Schema.optional(Schema.NullOr(Schema.String)),
  unavailable: Schema.optional(Schema.NullOr(Schema.Boolean)),
  note: Schema.optional(Schema.NullOr(Schema.String)),
});

const Catalog = Schema.Struct({ models: Schema.Array(Schema.Unknown) });

const decodeCatalog = Schema.decodeUnknownOption(Catalog);
const decodeModel = Schema.decodeUnknownOption(Model);

type Model = typeof Model.Type;

const available = (model: Model): boolean => {
  if (model.unavailable === true) return false;
  if (model.access === "premium_only" || model.note === PREMIUM_NOTE) return false;
  return model.section !== "defense";
};

const catalogModels = (payload: unknown): ReadonlyArray<Model> => {
  const models = Option.match(decodeCatalog(payload), {
    onNone: () => [] as ReadonlyArray<unknown>,
    onSome: (value) => value.models,
  });
  if (models.length === 0) raise(new Error("unexpected FreePi model catalog payload"));

  return models
    .flatMap((entry) => Option.match(decodeModel(entry), { onNone: () => [], onSome: (model) => [model] }))
    .filter(available)
    .sort((left, right) => compareText(left.id, right.id));
};

const configFor = (model: Model): Record<string, unknown> => {
  const config: Record<string, unknown> = {
    contextWindow: contextWindowFor(model.id),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
  };
  if (model.access === "free_unlimited" || model.free === true) config.free = true;
  return config;
};

export const freepiSource: ModelSource = {
  provider: "freepi",
  label: "FreePi",
  order: 65,
  phase: "fetch",

  fetch: () =>
    fetchDecoded(
      CATALOG_URL,
      { label: "FreePi model catalog", headers: { Accept: "application/json" } },
      async (response) => catalogModels(await response.json())
    ).pipe(
      Effect.map((catalog): SourceResult => {
        const models = idMap(
          catalog.map((model) => model.id),
          standardKey
        );
        const byUpstream = new Map(catalog.map((model) => [model.id, model]));
        const providerConfig = new Map(
          [...models.entries()].flatMap(([key, id]) => {
            const model = byUpstream.get(id);
            return model ? [[key, configFor(model)] as const] : [];
          })
        );
        return {
          ...sourceOf(models),
          providerConfig,
          managedKeys: ["contextWindow", "maxOutputTokens", "free"],
        };
      }),
      Effect.mapError((cause) => ({ provider: "freepi", message: cause.message }))
    ),
};
