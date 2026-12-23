import type { Hyper } from "@hyper/core";
import { registerAccountTools } from "@opendum/api/mcp/tools/accounts";
import { registerAnalyticsTools } from "@opendum/api/mcp/tools/analytics";
import { registerBillingTools } from "@opendum/api/mcp/tools/billing";
import { registerGatewayTools } from "@opendum/api/mcp/tools/gateway";
import { registerKeyTools } from "@opendum/api/mcp/tools/keys";
import { registerMetaTools } from "@opendum/api/mcp/tools/meta";
import { registerModelTools } from "@opendum/api/mcp/tools/models";
import { registerProviderTools } from "@opendum/api/mcp/tools/providers";
import { registerSessionTools } from "@opendum/api/mcp/tools/session";
import type { McpContext } from "@opendum/api/mcp/types";

export function registerTools(app: Hyper, context: McpContext): void {
  registerGatewayTools(app, context);
  registerModelTools(app, context);
  registerKeyTools(app, context);
  registerAccountTools(app, context);
  registerProviderTools(app, context);
  registerAnalyticsTools(app, context);
  registerBillingTools(app, context);
  registerSessionTools(app, context);
  registerMetaTools(app, context);
}
