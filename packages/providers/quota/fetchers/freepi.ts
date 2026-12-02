import { Effect } from "effect";

import {
  baseInfo,
  clampFraction,
  displayNumber,
  errorInfo,
  expiredInfo,
  formatFloat,
  isoOf,
  parseNumber,
  resetIso,
} from "@opendum/providers/quota/helpers";
import { quotaPayload, type Json } from "@opendum/providers/quota/fetchers/shared";
import type { AccountQuotaInfo, QuotaAccount, QuotaContext, QuotaGroupDisplay } from "@opendum/providers/quota/types";
import { AUTH_BASE_URL, CLIENT_VERSION, ME_PATH } from "@opendum/providers/auth/freepi/constants";

const SESSION_ID = crypto.randomUUID();

export function freepiQuota(
  ctx: QuotaContext,
  account: QuotaAccount,
  accessToken: string,
  forceRefresh: boolean
): Effect.Effect<AccountQuotaInfo> {
  const token = accessToken.trim();
  if (!token) {
    return Effect.succeed(expiredInfo("FreePi access token is missing. Re-authenticate this account."));
  }

  return quotaPayload(ctx, account, forceRefresh, {
    cache: "freepi:credits",
    method: "GET",
    url: `${AUTH_BASE_URL}${ME_PATH}`,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "x-session-id": SESSION_ID,
      "x-client-version": CLIENT_VERSION,
    },
    label: "FreePi credits",
    expiredMessage: "FreePi session is invalid or expired. Re-authenticate this account.",
  }).pipe(
    Effect.map((payload) => {
      if (!payload.ok) return payload.info;
      const groups = freepiGroups(payload.data);
      return groups.length > 0 ? baseInfo("success", groups) : errorInfo("FreePi did not return a usable credit balance");
    })
  );
}

function freepiGroups(payload: Json): QuotaGroupDisplay[] {
  const groups: QuotaGroupDisplay[] = [];
  const remaining = parseNumber(payload.remaining_credits_today);
  const allowance = parseNumber(payload.allowance_credits);

  if (remaining !== null && allowance !== null && allowance > 0) {
    const left = Math.max(0, remaining);
    const reset = isoOf(payload.refill_at);
    groups.push({
      name: "daily-credits",
      displayName: "Daily credits",
      remainingFraction: clampFraction(left / allowance),
      remainingRequests: displayNumber(left),
      maxRequests: displayNumber(allowance),
      usedRequests: displayNumber(Math.max(0, allowance - left)),
      resetTimeIso: reset,
      resetInHuman: resetIso(reset),
      remainingLabel: `${formatFloat(left)} / ${formatFloat(allowance)} credits`,
    });
  }

  const bonus = parseNumber(payload.bonus_credits);
  if (bonus !== null && bonus > 0) {
    groups.push(creditGroup("bonus-credits", "Bonus credits", bonus));
  }

  const premium = parseNumber(payload.premium_credits);
  if (payload.credit_tiers === true && premium !== null && premium > 0) {
    const reset = isoOf(payload.premium_expires_at);
    groups.push({
      ...creditGroup("premium-credits", "Premium credits", premium),
      resetTimeIso: reset,
      resetInHuman: resetIso(reset),
    });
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
