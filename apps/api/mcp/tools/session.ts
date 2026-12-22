import { z } from "zod";
import { call, needsUser, type ToolEnv, type ToolRegistrar } from "@opendum/api/mcp/tools/shared";

export function registerSessionTools(server: ToolRegistrar, env: ToolEnv): void {
  server.registerTool(
    "session_read",
    {
      title: "Session",
      description:
        "Read the session context: user id, points balance, and sharing setting for the key owner.\n\nUse when: orient in the MCP session; find who the key belongs to.\nRisk: read.",
    },
    async () => {
      const guard = needsUser(env);
      const points = await call("read balance", env.context.web.points.pointStatus(guard.userId));
      const sharing = await call("read sharing", env.context.web.sharing.sharingEnabled(guard.userId));
      return {
        userId: guard.userId,
        points,
        sharing: { enabled: sharing },
      };
    }
  );

  server.registerTool(
    "sharing_read",
    {
      title: "Sharing status",
      description:
        "Read whether account sharing is enabled for the key owner. Sharing lets other users spend against your accounts' quota.\n\nUse when: check the sharing state before toggling it.\nRisk: read.",
    },
    async () => {
      const guard = needsUser(env);
      return call("read sharing", env.context.web.sharing.sharingEnabled(guard.userId));
    }
  );

  server.registerTool(
    "sharing_update",
    {
      title: "Update sharing",
      description:
        "Enable or disable account sharing for the key owner. Sharing affects how other users' requests can use your accounts.\n\nUse when: open or close your accounts to shared traffic.\nRisk: write.",
      inputSchema: z.object({ enabled: z.boolean() }),
    },
    async (args) => {
      const guard = needsUser(env);
      return call("update sharing", env.context.web.sharing.setSharing(guard.userId, args.enabled));
    }
  );
}
