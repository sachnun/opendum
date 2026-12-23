import type { Hyper } from "@hyper/core";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

export function registerBillingTools(app: Hyper, context: McpContext): void {
  app.post("/tools/billing_balance_read", { meta: { name: "billing_balance_read", mcp: { description: "Read the remaining opendum points for the key owner, including roaming point balances per API key.\n\nUse when: check whether chat_create can spend points.\nNote: Money amounts are point units, floating-point.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      return call("read balance", env.context.web.points.pointStatus(guard.userId));
    
});

  app.post("/tools/billing_summary_read", { meta: { name: "billing_summary_read", mcp: { description: "Read the billing summary: remaining points (with roaming by key) after claiming today's daily access points.\n\nUse when: one-call balance plus daily top-up status. Claiming is idempotent, once per day.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const claimed = await call("claim daily points", env.context.web.points.claimDaily(guard.userId));
      const status = await call("read balance", env.context.web.points.pointStatus(guard.userId));
      return { ...status, dailyClaimed: claimed };
    
});
}
