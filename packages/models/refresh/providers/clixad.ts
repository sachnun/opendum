import { Effect, Option, Schema } from "effect";
import { raise } from "@opendum/models/refresh/sources/raise";
import { idMap } from "@opendum/models/model-store";
import { fetchDecoded } from "@opendum/models/sync/http";
import { standardKey } from "@opendum/models/refresh/sources/keys";
import { sourceOf, type ModelSource, type SourceResult } from "@opendum/models/refresh/sources/types";
import { compareText } from "@opendum/models/compare";

const MODELS_URL = "https://clixad.onrender.com/v1/models";
const CLIENT_HEADER = "cli/0.0.1-beta.59";
const MAX_OUTPUT_TOKENS = 32768;
const DEFAULT_CONTEXT_WINDOW = 128000;

const Model = Schema.Struct({
  id: Schema.String,
  free: Schema.optional(Schema.NullOr(Schema.Boolean)),
  context_window: Schema.optional(Schema.NullOr(Schema.Number)),
});

const Catalog = Schema.Struct({ data: Schema.Array(Schema.Unknown) });

const decodeCatalog = Schema.decodeUnknownOption(Catalog);
const decodeModel = Schema.decodeUnknownOption(Model);

type Model = typeof Model.Type;

const keyOf = (id: string): string => (id.startsWith("claude-") ? id.replace(/\.(?=\d)/g, "-") : id);

const catalogModels = (payload: unknown): ReadonlyArray<Model> => {
  const entries = Option.match(decodeCatalog(payload), {
    onNone: () => [] as ReadonlyArray<unknown>,
    onSome: (value) => value.data,
  });
  if (entries.length === 0) raise(new Error("unexpected Clixad model catalog payload"));

  const models = entries
    .flatMap((entry) => Option.match(decodeModel(entry), { onNone: () => [], onSome: (model) => [model] }))
    .flatMap((model) => {
      const id = model.id.trim();
      return id ? [{ ...model, id }] : [];
    })
    .sort((left, right) => compareText(left.id, right.id));
  if (models.length === 0) raise(new Error("unexpected Clixad model catalog payload"));

  const free = models.filter((model) => model.free === true);
  return free.length > 0 ? free : models;
};

const configFor = (model: Model): Record<string, unknown> => ({
  contextWindow:
    model.context_window !== undefined && model.context_window !== null && model.context_window > 0
      ? Math.trunc(model.context_window)
      : DEFAULT_CONTEXT_WINDOW,
  maxOutputTokens: MAX_OUTPUT_TOKENS,
  ...(model.free === true ? { free: true } : {}),
});

export const clixadSource: ModelSource = {
  provider: "clixad",
  label: "Clixad",
  order: 90,
  phase: "fetch",

  fetch: () =>
    fetchDecoded(
      MODELS_URL,
      {
        label: "Clixad model catalog",
        headers: {
          Accept: "application/json",
          "X-Clixad-Client": CLIENT_HEADER,
          "X-Clixad-Ad-Surface": "terminal",
        },
      },
      async (response) => catalogModels(await response.json())
    ).pipe(
      Effect.map((catalog): SourceResult => {
        const models = idMap(
          catalog.map((model) => model.id),
          (id) => standardKey(keyOf(id))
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
      Effect.mapError((cause) => ({ provider: "clixad", message: cause.message }))
    ),
};
