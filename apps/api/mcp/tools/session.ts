import type { Hyper } from "@hyper/core";
import { z } from "zod";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

export function registerSessionTools(app: Hyper, context: McpContext): void {
  app.post("/tools/session_read", { meta: { name: "session_read", mcp: { description: "Read the session context: user id, points balance, and sharing setting for the key owner.\n\nUse when: orient in the MCP session; find who the key belongs to.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const points = await call("read balance", env.context.web.points.pointStatus(guard.userId));
      const sharing = await call("read sharing", env.context.web.sharing.sharingEnabled(guard.userId));
      return {
        userId: guard.userId,
        points,
        sharing: { enabled: sharing },
      };
    
});

  app.post("/tools/sharing_read", { meta: { name: "sharing_read", mcp: { description: "Read whether account sharing is enabled for the key owner. Sharing lets other users spend against your accounts' quota.\n\nUse when: check the sharing state before toggling it.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      return call("read sharing", env.context.web.sharing.sharingEnabled(guard.userId));
    
});

  app.post("/tools/sharing_update", { body: z.object({ enabled: z.boolean() }), meta: { name: "sharing_update", mcp: { description: "Enable or disable account sharing for the key owner. Sharing affects how other users' requests can use your accounts.\n\nUse when: open or close your accounts to shared traffic.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      return call("update sharing", env.context.web.sharing.setSharing(guard.userId, args.enabled));
    
});
}
