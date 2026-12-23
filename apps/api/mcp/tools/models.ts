import type { Hyper } from "@hyper/core";
import { z } from "zod";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

export function registerModelTools(app: Hyper, context: McpContext): void {
  app.post("/tools/models_catalog_read", { meta: { name: "models_catalog_read", mcp: { description: "Read the full model catalog ids known to opendum, regardless of key access.\n\nUse when: browse every model id; find ids that models_list hides behind key policy.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
return env.context.web.models.knownModels();
});

  app.post("/tools/models_search", { meta: { name: "models_search", mcp: { description: "Search the models available to the connected user, with provider and enabled state per model.\n\nUse when: dashboard-style model discovery; check which models are enabled for the user.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("search models", env.context.web.models.searchModels(guard.userId));
      return result;
    
});

  app.post("/tools/models_families_list", { meta: { name: "models_families_list", mcp: { description: "List model families with their model counts from the opendum catalog.\n\nUse when: group models by family for exploration.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
return env.context.web.models.familyCounts();
});

  app.post("/tools/models_stats_read", { body: z.object({ models: z.array(z.string()).max(50).describe("Model ids from models_list") }), meta: { name: "models_stats_read", mcp: { description: "Read usage statistics for a batch of models: request and token totals, success rate, daily requests, latency.\n\nUse when: rank models by real usage; evaluate a model before selecting it.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read model stats", env.context.web.models.getModelStats(guard.userId, args));
      return result;
    
});

  app.post("/tools/models_detailed_list", { body: z.object({ includeStats: z.boolean().optional().describe("Attach usage stats per model") }), meta: { name: "models_detailed_list", mcp: { description: "List the dashboard model catalog with enabled state, providers, per-model info, and optionally usage stats.\n\nUse when: full catalog audit; verify which models are enabled but unavailable.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("list detailed models", env.context.web.models.listModels(guard.userId, args));
      return result;
    
});

  app.post("/tools/models_enabled_update", { body: z.object({
        modelId: z.string().min(1).describe("Model id from models_list"),
        enabled: z.boolean(),
      }), meta: { name: "models_enabled_update", mcp: { description: "Enable or disable one model for the connected user. Disabled models vanish from models_list and chat_create.\n\nUse when: restrict the user's model set; re-enable a model.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("update model status", env.context.web.models.enableModel(guard.userId, args));
      return result;
    
});
}
