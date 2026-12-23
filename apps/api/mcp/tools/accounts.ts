import type { Hyper } from "@hyper/core";
import { z } from "zod";
import {call, needsUser, envFromCtx} from "@opendum/api/mcp/tools/shared";
import type { McpContext } from "@opendum/api/mcp/types";

const PROVIDER = z.string().trim().min(1).describe("Provider key, e.g. codex, cline, antigravity");
const ACCOUNT_ID = z.string().trim().min(1);

export function registerAccountTools(app: Hyper, context: McpContext): void {
  app.post("/tools/accounts_list", { meta: { name: "accounts_list", mcp: { description: "List the connected user's provider accounts with provider, name, and status.\n\nUse when: see which provider connections back the gateway.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("list accounts", env.context.web.accounts.listAccounts(guard.userId));
      return result;
    
});

  app.post("/tools/accounts_overview_read", { meta: { name: "accounts_overview_read", mcp: { description: "Read an overview of all provider accounts: health, indicators, and per-provider summaries.\n\nUse when: get a single health snapshot across every provider.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("read accounts overview", env.context.web.accounts.getAccountOverview(guard.userId, { autoPin: false }));
      return result;
    
});

  app.post("/tools/accounts_ping_read", { meta: { name: "accounts_ping_read", mcp: { description: "Ping all provider accounts to check which are reachable right now.\n\nUse when: verify provider connectivity before debugging request failures.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);

      const guard = needsUser(env);
      const result = await call("ping accounts", env.context.web.accounts.getAccountPing(guard.userId, { autoPin: false }));
      return result;
    
});

  app.post("/tools/accounts_by_provider_list", { body: z.object({ provider: PROVIDER }), meta: { name: "accounts_by_provider_list", mcp: { description: "List the accounts belonging to one provider.\n\nUse when: inspect a single provider's connections.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("list accounts by provider", env.context.web.accounts.listByProvider(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_detail_read", { body: z.object({ provider: PROVIDER }), meta: { name: "accounts_detail_read", mcp: { description: "Read detailed accounts for one provider, including model health per account.\n\nUse when: drill into why a provider serves fewer models than expected.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read account details", env.context.web.accounts.accountsDetailed(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_stats_read", { body: z.object({ accountIds: z.array(ACCOUNT_ID).max(50) }), meta: { name: "accounts_stats_read", mcp: { description: "Read usage stats for a batch of provider accounts.\n\nUse when: find which account carries most traffic.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read account stats", env.context.web.accounts.getAccountStats(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_create", { body: z.object({
        provider: z.string().min(1),
        name: z.string().optional(),
        token: z.string().min(1),
        cfAccountId: z.string().optional(),
        platformKey: z.string().optional(),
      }), meta: { name: "accounts_create", mcp: { description: "Connect a provider account with an API token for the connected user.\n\nUse when: add a new provider credential to the gateway.\nNote: Handle the token as a secret; it is stored encrypted.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("create account", env.context.web.accounts.createAccount(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_update", { body: z.object({
        id: ACCOUNT_ID,
        name: z.string().max(120).optional(),
        isActive: z.boolean().optional(),
        disabledUntil: z.string().datetime().nullable().optional(),
      }), meta: { name: "accounts_update", mcp: { description: "Rename an account, or activate/deactivate it, or set a cooldown. Pass disabledUntil as ISO date-time or null to clear it.\n\nUse when: quarantine a misbehaving account without deleting it.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("update account", env.context.web.accounts.updateAccount(guard.userId, {
        id: args.id,
        name: args.name,
        isActive: args.isActive,
        disabledUntil: args.disabledUntil === undefined ? undefined : args.disabledUntil ? new Date(args.disabledUntil) : null,
      }));
      return result;
    
});

  app.post("/tools/accounts_delete", { body: z.object({ id: ACCOUNT_ID }), meta: { name: "accounts_delete", mcp: { description: "Delete a provider account and its stored credential permanently.\n\nUse when: disconnect a provider entirely.\nRisk: destructive." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("delete account", env.context.web.accounts.deleteAccount(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_pin_toggle", { body: z.object({ providerKey: z.string().trim().min(1) }), meta: { name: "accounts_pin_toggle", mcp: { description: "Pin or unpin a provider so routing prefers it. Calling again unpins.\n\nUse when: steer traffic toward a preferred provider.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("toggle pinned provider", env.context.web.accounts.togglePinnedProvider(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_model_enable_update", { body: z.object({ accountId: ACCOUNT_ID, modelId: z.string().trim().min(1), enabled: z.boolean() }), meta: { name: "accounts_model_enable_update", mcp: { description: "Enable or disable one model on one specific provider account.\n\nUse when: stop a single account from serving a model while others keep serving it.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("update account model", env.context.web.accounts.enableModel(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_error_history_read", { body: z.object({ accountId: ACCOUNT_ID, limit: z.number().int().min(1).max(200).optional() }), meta: { name: "accounts_error_history_read", mcp: { description: "Read recent error history entries for one account.\n\nUse when: diagnose why an account is failing.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read error history", env.context.web.accounts.errorHistory(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_error_histories_read", { body: z.object({ accountIds: z.array(ACCOUNT_ID).max(50), limit: z.number().int().min(1).max(200).optional() }), meta: { name: "accounts_error_histories_read", mcp: { description: "Read error history for a batch of accounts at once, keyed by account id.\n\nUse when: compare failures across several accounts.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read error histories", env.context.web.accounts.errorHistories(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_errors_resolve", { body: z.object({ accountId: ACCOUNT_ID }), meta: { name: "accounts_errors_resolve", mcp: { description: "Clear an account's error counters and history, and re-activate it if it was marked failed.\n\nUse when: an account recovered and should serve traffic again.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("resolve account errors", env.context.web.accounts.resolveAccountErrors(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_auth_url_read", { body: z.object({ provider: z.string().min(1).describe("OAuth provider key") }), meta: { name: "accounts_auth_url_read", mcp: { description: "Build the browser OAuth authorize URL for a provider. Open the URL, authorize, then pass the callback URL to accounts_auth_exchange.\n\nUse when: connect an OAuth provider account (browser login).\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      needsUser(env);
      const result = await call("build auth URL", env.context.web.accountAuth.authUrlFor({ provider: args.provider }));
      return result;
    
});

  app.post("/tools/accounts_auth_exchange", { body: z.object({
        provider: z.string().min(1),
        callbackUrl: z.string().min(1),
        state: z.string().nullable().optional(),
        codeVerifier: z.string().nullable().optional(),
      }), meta: { name: "accounts_auth_exchange", mcp: { description: "Exchange an OAuth callback URL (with code and state) for a connected provider account.\n\nUse when: complete the browser OAuth flow started with accounts_auth_url_read.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("exchange OAuth code", env.context.web.accountAuth.exchangeAccount(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_device_initiate", { body: z.object({ provider: z.string().min(1), method: z.string().optional() }), meta: { name: "accounts_device_initiate", mcp: { description: "Start a device-code authorization flow for a provider. Returns a user code and verification URL for the user to approve elsewhere.\n\nUse when: connect a provider that uses device login.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      needsUser(env);
      const result = await call("initiate device auth", env.context.web.accountAuth.initiateDeviceAuth(args));
      return result;
    
});

  app.post("/tools/accounts_device_poll", { body: z.object({
        provider: z.string().min(1),
        deviceCode: z.string().min(1),
        userCode: z.string().optional(),
        codeVerifier: z.string().optional(),
        method: z.string().optional(),
        machineId: z.string().optional(),
      }), meta: { name: "accounts_device_poll", mcp: { description: "Poll a device-code authorization flow. Status is pending, error, or success; on success the account is stored.\n\nUse when: check whether the user approved the device code.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("poll device auth", env.context.web.accountAuth.pollAuth(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_codex_connect", { body: z.object({ sessionJson: z.string().min(1) }), meta: { name: "accounts_codex_connect", mcp: { description: "Connect a Codex account from an exported session JSON.\n\nUse when: import a Codex session obtained from the Codex CLI.\nNote: The session JSON contains credentials; handle it as a secret.\nRisk: write." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("connect Codex session", env.context.web.accountAuth.connectCodex(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_quota_read", { body: z.object({
        provider: z.string().min(1),
        accountId: ACCOUNT_ID,
        forceRefresh: z.boolean().optional(),
      }), meta: { name: "accounts_quota_read", mcp: { description: "Read the current quota of one provider account: limits, remaining, reset timing.\n\nUse when: check how much of a provider's quota is left.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read account quota", env.context.web.accountQuota.getAccountQuota(guard.userId, args));
      return result;
    
});

  app.post("/tools/accounts_quotas_list", { body: z.object({
        provider: z.string().min(1),
        accountIds: z.array(ACCOUNT_ID).min(1).max(100),
        forceRefresh: z.boolean().optional(),
      }), meta: { name: "accounts_quotas_list", mcp: { description: "Read quotas for a batch of accounts of one quota-capable provider.\n\nUse when: compare quota across many accounts at once.\nRisk: read." } } }, async (input) => {
const env = envFromCtx(context, input.ctx);
const args = input.body;

      const guard = needsUser(env);
      const result = await call("read account quotas", env.context.web.accountQuota.getAccountQuotas(guard.userId, args));
      return result;
    
});
}
