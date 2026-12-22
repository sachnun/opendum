import { z } from "zod";
import { call, needsUser, type ToolEnv, type ToolRegistrar } from "@opendum/api/mcp/tools/shared";

export function registerModelTools(server: ToolRegistrar, env: ToolEnv): void {
  server.registerTool(
    "models_catalog_read",
    {
      title: "Model catalog",
      description:
        "Read the full model catalog ids known to opendum, regardless of key access.\n\nUse when: browse every model id; find ids that models_list hides behind key policy.\nRisk: read.",
    },
    async () => env.context.web.models.knownModels()
  );

  server.registerTool(
    "models_search",
    {
      title: "Search models",
      description:
        "Search the models available to the connected user, with provider and enabled state per model.\n\nUse when: dashboard-style model discovery; check which models are enabled for the user.\nRisk: read.",
    },
    async () => {
      const guard = needsUser(env);
      const result = await call("search models", env.context.web.models.searchModels(guard.userId));
      return result;
    }
  );

  server.registerTool(
    "models_families_list",
    {
      title: "Model families",
      description:
        "List model families with their model counts from the opendum catalog.\n\nUse when: group models by family for exploration.\nRisk: read.",
    },
    async () => env.context.web.models.familyCounts()
  );

  server.registerTool(
    "models_stats_read",
    {
      title: "Model stats",
      description:
        "Read usage statistics for a batch of models: request and token totals, success rate, daily requests, latency.\n\nUse when: rank models by real usage; evaluate a model before selecting it.\nRisk: read.",
      inputSchema: z.object({ models: z.array(z.string()).max(50).describe("Model ids from models_list") }),
    },
    async (args) => {
      const guard = needsUser(env);
      const result = await call("read model stats", env.context.web.models.getModelStats(guard.userId, args));
      return result;
    }
  );

  server.registerTool(
    "models_detailed_list",
    {
      title: "Detailed model list",
      description:
        "List the dashboard model catalog with enabled state, providers, per-model info, and optionally usage stats.\n\nUse when: full catalog audit; verify which models are enabled but unavailable.\nRisk: read.",
      inputSchema: z.object({ includeStats: z.boolean().optional().describe("Attach usage stats per model") }),
    },
    async (args) => {
      const guard = needsUser(env);
      const result = await call("list detailed models", env.context.web.models.listModels(guard.userId, args));
      return result;
    }
  );

  server.registerTool(
    "models_enabled_update",
    {
      title: "Enable or disable model",
      description:
        "Enable or disable one model for the connected user. Disabled models vanish from models_list and chat_create.\n\nUse when: restrict the user's model set; re-enable a model.\nRisk: write.",
      inputSchema: z.object({
        modelId: z.string().min(1).describe("Model id from models_list"),
        enabled: z.boolean(),
      }),
    },
    async (args) => {
      const guard = needsUser(env);
      const result = await call("update model status", env.context.web.models.enableModel(guard.userId, args));
      return result;
    }
  );
}
