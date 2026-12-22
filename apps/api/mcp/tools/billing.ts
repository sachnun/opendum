import { call, needsUser, type ToolEnv, type ToolRegistrar } from "@opendum/api/mcp/tools/shared";

export function registerBillingTools(server: ToolRegistrar, env: ToolEnv): void {
  server.registerTool(
    "billing_balance_read",
    {
      title: "Account balance",
      description:
        "Read the remaining opendum points for the key owner, including roaming point balances per API key.\n\nUse when: check whether chat_create can spend points.\nNote: Money amounts are point units, floating-point.\nRisk: read.",
    },
    async () => {
      const guard = needsUser(env);
      return call("read balance", env.context.web.points.pointStatus(guard.userId));
    }
  );

  server.registerTool(
    "billing_summary_read",
    {
      title: "Billing summary",
      description:
        "Read the billing summary: remaining points (with roaming by key) after claiming today's daily access points.\n\nUse when: one-call balance plus daily top-up status. Claiming is idempotent, once per day.\nRisk: read.",
    },
    async () => {
      const guard = needsUser(env);
      const claimed = await call("claim daily points", env.context.web.points.claimDaily(guard.userId));
      const status = await call("read balance", env.context.web.points.pointStatus(guard.userId));
      return { ...status, dailyClaimed: claimed };
    }
  );
}
