import { registerAccountTools } from "@opendum/api/mcp/tools/accounts";
import { registerAnalyticsTools } from "@opendum/api/mcp/tools/analytics";
import { registerBillingTools } from "@opendum/api/mcp/tools/billing";
import { registerGatewayTools } from "@opendum/api/mcp/tools/gateway";
import { registerKeyTools } from "@opendum/api/mcp/tools/keys";
import { registerMetaTools } from "@opendum/api/mcp/tools/meta";
import { registerModelTools } from "@opendum/api/mcp/tools/models";
import { registerProviderTools } from "@opendum/api/mcp/tools/providers";
import { registerSessionTools } from "@opendum/api/mcp/tools/session";
import type { ToolEnv, ToolRegistry, ToolRegistrar } from "@opendum/api/mcp/tools/shared";

export function registerTools(registry: ToolRegistry | ToolRegistrar, env: ToolEnv): void {
  registerGatewayTools(registry, env);
  registerModelTools(registry, env);
  registerKeyTools(registry, env);
  registerAccountTools(registry, env);
  registerProviderTools(registry, env);
  registerAnalyticsTools(registry, env);
  registerBillingTools(registry, env);
  registerSessionTools(registry, env);
  registerMetaTools(registry, env);
}
