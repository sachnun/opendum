import type { Hyper } from "@hyper/core";
import { z } from "zod";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

const SLUG = z.string().trim().toLowerCase().min(1).describe("Custom provider slug");

const CUSTOM_MODEL = z.object({
  modelId: z.string().trim().min(1).max(120),
  upstream: z.string().trim().max(200).optional(),
  aliased: z.boolean().optional(),
  authless: z.boolean().optional(),
  minTier: z.string().trim().max(60).optional(),
  allowedTiers: z.array(z.string().trim().min(1)).optional(),
  customFlags: z
    .object({
      responses_api: z.boolean().optional(),
      top_p_deprecated: z.boolean().optional(),
      convert_external_images: z.boolean().optional(),
    })
    .optional(),
});

export function registerProviderTools(app: Hyper, context: McpContext): void {
  app.post("/tools/providers_list", { meta: { name: "providers_list", mcp: { description: "List the user's custom OpenAI-compatible providers with base URL, enabled state, and model counts.\n\nUse when: manage third-party endpoints behind the gateway.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("list custom providers", env.context.web.customProviders.listCustomProviders(guard.userId));
      return result;
    
});

  app.post("/tools/providers_create", { body: z.object({
        slug: SLUG,
        name: z.string().trim().min(1).max(120),
        baseUrl: z.string().trim().min(1).max(500),
        extraHeaders: z.record(z.string(), z.string()).optional(),
      }), meta: { name: "providers_create", mcp: { description: "Create a custom OpenAI-compatible provider with a base URL and optional default headers.\n\nUse when: expose an OpenAI-compatible endpoint through opendum.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("create custom provider", env.context.web.customProviders.createCustomProvider(guard.userId, args));
      return result;
    
});

  app.post("/tools/providers_update", { body: z.object({
        slug: SLUG,
        name: z.string().trim().min(1).max(120).optional(),
        baseUrl: z.string().trim().min(1).max(500).optional(),
        extraHeaders: z.record(z.string(), z.string()).optional(),
        enabled: z.boolean().optional(),
      }), meta: { name: "providers_update", mcp: { description: "Update a custom provider's name, base URL, headers, or enabled state.\n\nUse when: repoint a provider or pause it without deleting.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("update custom provider", env.context.web.customProviders.updateCustomProvider(guard.userId, args));
      return result;
    
});

  app.post("/tools/providers_delete", { body: z.object({ slug: SLUG }), meta: { name: "providers_delete", mcp: { description: "Delete a custom provider and its stored model config.\n\nUse when: remove a third-party endpoint entirely.\nRisk: destructive." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("delete custom provider", env.context.web.customProviders.deleteCustomProvider(guard.userId, args.slug));
      return result;
    
});

  app.post("/tools/providers_connect", { body: z.object({
        slug: SLUG,
        token: z.string().trim().min(1),
        name: z.string().trim().max(120).optional(),
      }), meta: { name: "providers_connect", mcp: { description: "Connect (or update) an account credential for a custom provider. The token is stored encrypted.\n\nUse when: attach a key to a custom endpoint so its models can serve.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("connect custom provider", env.context.web.customProviders.connectCustom(guard.userId, args.slug, args.token, args.name));
      return result;
    
});

  app.post("/tools/providers_models_sync", { body: z.object({ slug: SLUG, token: z.string().trim().optional() }), meta: { name: "providers_models_sync", mcp: { description: "Fetch the model list from a custom provider's endpoint and upsert it into opendum.\n\nUse when: refresh a custom provider's models after the upstream changes.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("sync custom models", env.context.web.customProviders.syncCustomModels(guard.userId, args.slug, args.token));
      return result;
    
});

  app.post("/tools/providers_models_preview", { body: z.object({
        baseUrl: z.string().trim().min(1).max(500),
        extraHeaders: z.record(z.string(), z.string()).optional(),
        token: z.string().trim().optional(),
      }), meta: { name: "providers_models_preview", mcp: { description: "Preview the models an OpenAI-compatible base URL exposes, without saving anything.\n\nUse when: validate a base URL and token before creating the provider.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      needsUser(env);
      const result = await call("preview custom models", env.context.web.customProviders.previewCustomModels(args));
      return result;
    
});

  app.post("/tools/providers_models_upsert", { body: z.object({ slug: SLUG, models: z.array(CUSTOM_MODEL).min(1).max(500) }), meta: { name: "providers_models_upsert", mcp: { description: "Upsert model configs (upstream mapping, tiers, authless, flags) for a custom provider.\n\nUse when: hand-tune which upstream model each opendum id resolves to.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("upsert custom models", env.context.web.customProviders.upsertCustomModels(guard.userId, args.slug, args.models));
      return result;
    
});

  app.post("/tools/providers_model_delete", { body: z.object({ slug: SLUG, modelId: z.string().trim().min(1).max(120) }), meta: { name: "providers_model_delete", mcp: { description: "Delete one model config from a custom provider.\n\nUse when: hide a single upstream model from the gateway.\nRisk: destructive." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("delete custom model", env.context.web.customProviders.deleteCustomModel(guard.userId, args.slug, args.modelId));
      return result;
    
});
}
