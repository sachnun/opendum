import type { Hyper } from "@hyper/core";
import { z } from "zod";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

const PERIOD = z.enum(["5m", "15m", "30m", "1h", "6h", "24h", "7d", "30d", "90d"]);
const FILTER = z.union([PERIOD, z.object({ from: z.string().min(1), to: z.string().min(1) })]);

export function registerAnalyticsTools(app: Hyper, context: McpContext): void {
  app.post("/tools/analytics_overview_read", { meta: { name: "analytics_overview_read", mcp: { description: "Read a 24h usage overview: requests, tokens, errors, success rate, average duration.\n\nUse when: quick health-of-usage snapshot.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("read analytics overview", env.context.web.analytics.getAnalyticsOverview(guard.userId));
      return result;
    
});

  app.post("/tools/analytics_data_read", { body: z.object({
        filter: FILTER.optional().describe("Period like 24h, 7d, 30d, or a {from, to} range"),
        apiKeyId: z.string().trim().min(1).optional(),
        includeSeries: z.boolean().optional(),
      }), meta: { name: "analytics_data_read", mcp: { description: "Read analytics aggregates for a period (or custom from/to range), with totals and optionally time series, optionally scoped to one API key.\n\nUse when: analyze request and token trends over time.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read analytics data", env.context.web.analytics.getAnalyticsData(guard.userId, args));
      return result;
    
});

  app.post("/tools/analytics_series_read", { body: z.object({
        filter: FILTER.optional(),
        apiKeyId: z.string().trim().min(1).optional(),
      }), meta: { name: "analytics_series_read", mcp: { description: "Read time series of requests, token usage, success rate, and duration for a period, optionally scoped to one API key.\n\nUse when: chart usage over time.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read analytics series", env.context.web.analytics.getAnalyticsSeries(guard.userId, args));
      return result;
    
});

  app.post("/tools/analytics_usage_list", { body: z.object({ range: PERIOD.default("30d") }), meta: { name: "analytics_usage_list", mcp: { description: "List raw usage log rows for a period (provider, model, status, tokens, duration), newest first, up to 100 rows.\n\nUse when: audit individual requests; find expensive or failing calls.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("list usage rows", env.context.web.analytics.getUsageRows(guard.userId, args));
      return result;
    
});
}
