import { Effect } from "effect";

import { OAuthProvider, type Json } from "@opendum/providers/provider";
import { JSONPoster } from "@opendum/providers/http";
import { Value } from "@opendum/providers/helpers";
import { ProviderCredentialFailure } from "@opendum/providers/errors";
import type {
  ProviderAccount,
  ProviderFailure,
  ProviderRequest,
  RefreshedCredentials,
  ProviderCredentialFailure as ProviderCredentialFailureType,
} from "@opendum/providers/types";
import {
  API_BASE_URL,
  AUTH_BASE_URL,
  CLIENT_VERSION,
  ME_PATH,
  REFRESH_BUFFER_MS,
  tokenExpiry,
} from "@opendum/providers/auth/freepi/constants";

export const SUPPORTED_FREEPI = new Set([
  "model",
  "messages",
  "temperature",
  "top_p",
  "max_tokens",
  "max_completion_tokens",
  "stream",
  "stream_options",
  "tools",
  "tool_choice",
  "parallel_tool_calls",
  "presence_penalty",
  "frequency_penalty",
  "n",
  "stop",
  "seed",
  "response_format",
  "reasoning",
  "reasoning_effort",
]);

const CLI_PREAMBLE =
  "You are an expert coding assistant operating inside pi, a coding agent harness. You help users by reading files, executing commands, editing code, and writing new files.";

const CLI_DECOY = CLI_PREAMBLE.slice(0, CLI_PREAMBLE.indexOf(".") + 1);

const SYSTEM_ROLES = new Set(["system", "developer"]);

function withDecoyText(text: string): string {
  return text.startsWith(CLI_DECOY) ? text : `${CLI_DECOY}\n${text}`;
}

function withDecoyContent(content: unknown): unknown {
  if (typeof content === "string") return withDecoyText(content);
  if (!Array.isArray(content)) return content;
  const index = content.findIndex((part) => typeof Value.record(part)?.text === "string");
  if (index < 0) return content;
  const part = Value.record(content[index]) ?? {};
  const next = content.slice();
  next[index] = { ...part, text: withDecoyText(Value.string(part.text)) };
  return next;
}

function withDecoy(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  const index = messages.findIndex((message) => SYSTEM_ROLES.has(Value.string(Value.record(message)?.role)));
  if (index < 0) return messages;
  const message = Value.record(messages[index]);
  if (!message) return messages;
  const next = messages.slice();
  next[index] = { ...message, content: withDecoyContent(message.content) };
  return next;
}

export class FreePiProvider extends OAuthProvider {
  readonly name = "freepi";
  protected readonly refreshBufferMs = REFRESH_BUFFER_MS;
  private readonly sessionId = crypto.randomUUID();

  protected exchange(
    refreshToken: string,
    _account: ProviderAccount
  ): Effect.Effect<RefreshedCredentials, ProviderCredentialFailureType> {
    const token = refreshToken.trim();
    if (!token) {
      return Effect.fail(
        new ProviderCredentialFailure({
          message: "FreePi access token is missing. Re-authenticate this account.",
          provider: this.name,
        })
      );
    }

    const sessionId = this.sessionId;
    return Effect.gen({ self: this }, function* () {
      const response = yield* Effect.tryPromise({
        try: () =>
          this.transport.direct(`${AUTH_BASE_URL}${ME_PATH}`, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
              "x-session-id": sessionId,
              "x-client-version": CLIENT_VERSION,
            },
          }),
        catch: (cause) =>
          new ProviderCredentialFailure({
            message: cause instanceof Error ? cause.message : String(cause),
            provider: this.name,
            cause,
          }),
      });

      if (!response.ok) {
        const body = yield* Effect.tryPromise({
          try: () => response.text(),
          catch: (cause) =>
            new ProviderCredentialFailure({
              message: cause instanceof Error ? cause.message : String(cause),
              provider: this.name,
              cause,
            }),
        });
        return yield* Effect.fail(
          new ProviderCredentialFailure({
            message: `freepi token check failed: ${response.status} ${body.slice(0, 1024)}`,
            provider: this.name,
            status: response.status,
          })
        );
      }

      return { accessToken: token, refreshToken: token, expiresAt: tokenExpiry(token) };
    });
  }

  makeRequest(request: ProviderRequest): Effect.Effect<Response, ProviderFailure> {
    const payload: Json = this.filterParams(request.body, SUPPORTED_FREEPI);
    payload.model = this.upstream(Value.string(request.body.model));
    payload.stream = request.stream;
    payload.messages = withDecoy(payload.messages);

    return JSONPoster.withAuth({
      provider: this.name,
      fetchFn: this.transport.direct,
      url: `${API_BASE_URL}/chat/completions`,
      bearer: request.credentials,
      payload,
      stream: request.stream,
      headers: {
        "x-session-id": this.sessionId,
        "x-client-version": CLIENT_VERSION,
      },
      onStart: request.onResponseStart,
    });
  }
}
