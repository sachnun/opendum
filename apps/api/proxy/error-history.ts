import { Effect } from "effect";
import { accountErrorUpsert } from "@opendum/database/queries/runtime";

const DEFAULT_TTL = 14 * 24 * 60 * 60;
const RATE_LIMIT_TTL = 3 * 24 * 60 * 60;

export type ErrorHistoryEntry = {
  id: string;
  providerAccountId: string;
  ownerUserId: string;
  model: string | null;
  errorCode: number;
  errorMessage: string;
  createdAt: string;
};

export function historyTtl(statusCode: number): number {
  return statusCode === 429 ? RATE_LIMIT_TTL : DEFAULT_TTL;
}

export function dedupeKey(
  accountId: string,
  model: string | null,
  statusCode: number,
  message: string
): string {
  const hash = new Bun.CryptoHasher("sha256")
    .update([accountId, model ?? "", String(statusCode), message].join("\u0000"))
    .digest("hex");
  return `${accountId}:${hash}`;
}

export function upsertHistory(
  accountId: string,
  userId: string,
  model: string | null,
  statusCode: number,
  message: string,
  createdAt: Date
): Effect.Effect<void> {
  return accountErrorUpsert({
    id: crypto.randomUUID(),
    providerAccountId: accountId,
    ownerUserId: userId,
    model,
    errorCode: statusCode,
    errorMessage: message,
    createdAt,
    dedupeKey: dedupeKey(accountId, model, statusCode, message),
  }).pipe(
    Effect.tapError((error) =>
      Effect.logDebug("error history write failed").pipe(
        Effect.annotateLogs({ accountId, error: String(error) })
      )
    ),
    Effect.ignore
  );
}
