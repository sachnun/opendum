import { Effect } from "effect";

import {
  baseInfo,
  clampFraction,
  displayNumber,
  errorInfo,
  expiredInfo,
  formatFloat,
  parseNumber,
  parseRecord,
} from "@opendum/providers/quota/helpers";
import type { AccountQuotaInfo, QuotaAccount, QuotaContext, QuotaGroupDisplay } from "@opendum/providers/quota/types";
import { quotaPayload, type Json } from "@opendum/providers/quota/fetchers/shared";
import {
  AD_SURFACE_HEADER,
  AD_SURFACE_TERMINAL,
  API_BASE_URL,
  CLIENT_HEADER,
  CLIENT_HEADER_NAME,
  WALLET_PATH,
} from "@opendum/providers/auth/clixad/constants";

export function clixadQuota(
  ctx: QuotaContext,
  account: QuotaAccount,
  accessToken: string,
  forceRefresh: boolean
): Effect.Effect<AccountQuotaInfo> {
  const token = accessToken.trim();
  if (!token) {
    return Effect.succeed(expiredInfo("Clixad access token is missing. Re-authenticate this account."));
  }

  return quotaPayload(ctx, account, forceRefresh, {
    cache: "clixad:wallet",
    method: "GET",
    url: `${API_BASE_URL}${WALLET_PATH}`,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      [CLIENT_HEADER_NAME]: CLIENT_HEADER,
      [AD_SURFACE_HEADER]: AD_SURFACE_TERMINAL,
    },
    label: "Clixad wallet",
    expiredMessage: "Clixad session is invalid or expired. Re-authenticate this account.",
  }).pipe(
    Effect.map((payload) => {
      if (!payload.ok) return payload.info;
      const groups = clixadGroups(payload.data);
      return groups.length > 0 ? baseInfo("success", groups) : errorInfo("Clixad wallet did not return a usable balance");
    })
  );
}

function clixadGroups(payload: Json): QuotaGroupDisplay[] {
  const groups: QuotaGroupDisplay[] = [];
  const free = parseRecord(payload.free_tier);
  if (free) {
    const allowance = parseNumber(free.daily_credits);
    const remaining = parseNumber(free.credits_left);
    if (allowance !== null && remaining !== null && allowance > 0) {
      const left = Math.max(0, remaining);
      groups.push({
        name: "daily-credits",
        displayName: "Daily credits",
        remainingFraction: clampFraction(left / allowance),
        remainingRequests: displayNumber(left),
        maxRequests: displayNumber(allowance),
        usedRequests: displayNumber(Math.max(0, allowance - left)),
        resetTimeIso: null,
        resetInHuman: null,
        remainingLabel: `${formatFloat(left)} / ${formatFloat(allowance)} credits`,
      });
    }
    const extra = parseNumber(free.extra_credits);
    if (extra !== null && extra > 0) {
      groups.push(creditGroup("extra-credits", "Extra credits", extra));
    }
  }

  const balance = parseNumber(payload.balance);
  if (balance !== null && balance > 0) {
    groups.push(creditGroup("credits", "Credits", balance));
  }

  const premium = parseRecord(payload.premium);
  if (premium) {
    const credits = parseNumber(premium.credits);
    if (credits !== null && credits > 0) {
      groups.push(creditGroup("premium-credits", "Premium credits", credits));
    } else if (premium.unlocked === true) {
      groups.push({
        name: "premium-credits",
        displayName: "Premium credits",
        remainingFraction: 1,
        remainingRequests: 1,
        maxRequests: 1,
        usedRequests: 0,
        resetTimeIso: null,
        resetInHuman: null,
        remainingLabel: "Unlocked",
      });
    }
  }

  return groups;
}

function creditGroup(name: string, displayName: string, amount: number): QuotaGroupDisplay {
  return {
    name,
    displayName,
    remainingFraction: 1,
    remainingRequests: displayNumber(amount),
    maxRequests: displayNumber(amount),
    usedRequests: 0,
    resetTimeIso: null,
    resetInHuman: null,
    remainingLabel: `${formatFloat(amount)} credits`,
  };
}
