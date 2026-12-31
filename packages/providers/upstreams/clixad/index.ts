import { Effect } from "effect";

import { JSONPoster, RequestFailure } from "@opendum/providers/http";
import { Value } from "@opendum/providers/helpers";
import { ProviderCredentialFailure } from "@opendum/providers/errors";
import { OAuthProvider, type Json } from "@opendum/providers/provider";
import type {
  ProviderAccount,
  ProviderFailure,
  ProviderRequest,
  RefreshedCredentials,
  ProviderCredentialFailure as ProviderCredentialFailureType,
} from "@opendum/providers/types";
import {
  AD_SURFACE_HEADER,
  AD_SURFACE_TERMINAL,
  API_BASE_URL,
  CHAT_PATH,
  CLIENT_HEADER,
  CLIENT_HEADER_NAME,
  REFRESH_BUFFER_MS,
  WALLET_PATH,
  tokenExpiry,
} from "@opendum/providers/auth/clixad/constants";

export const SUPPORTED_CLIXAD = new Set([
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

function reasoningTextFromDetails(raw: unknown): string {
  if (!Array.isArray(raw)) return "";
  const parts: string[] = [];
  for (const item of raw) {
    const detail = Value.record(item);
    if (!detail) continue;
    if (detail.type === "reasoning.text" && typeof detail.text === "string" && detail.text.length > 0) {
      parts.push(detail.text);
    } else if (
      detail.type === "reasoning.summary" &&
      typeof detail.summary === "string" &&
      detail.summary.length > 0
    ) {
      parts.push(detail.summary);
    }
  }
  return parts.join("");
}

function injectVisibleReasoning(payload: unknown): void {
  const record = Value.record(payload);
  if (!record) return;
  const choices = record.choices;
  if (!Array.isArray(choices)) return;
  for (const rawChoice of choices) {
    const choice = Value.record(rawChoice);
    if (!choice) continue;
    for (const rawPart of [choice.delta, choice.message]) {
      const part = Value.record(rawPart);
      if (!part) continue;
      if (typeof part.reasoning_content === "string" && part.reasoning_content.length > 0) continue;
      const text = reasoningTextFromDetails(part.reasoning_details);
      if (text) part.reasoning_content = text;
    }
  }
}

function transformSseLine(line: string): string {
  const clean = line.endsWith("\r") ? line.slice(0, -1) : line;
  const match = /^data:\s?(.*)$/.exec(clean);
  if (!match) return `${clean}\n`;
  const payload = match[1] ?? "";
  if (payload.trim() === "[DONE]") return `${clean}\n`;
  const parsed = Value.parseJson(payload);
  if (parsed === null) return `${clean}\n`;
  injectVisibleReasoning(parsed);
  return `data: ${JSON.stringify(parsed)}\n`;
}

function transformSse(body: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = "";

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          buffer += decoder.decode();
          if (buffer.length > 0) {
            controller.enqueue(encoder.encode(transformSseLine(buffer)));
            buffer = "";
          }
          controller.close();
          return;
        }
        buffer += decoder.decode(value, { stream: true });
        let index = buffer.indexOf("\n");
        if (index < 0) continue;
        let output = "";
        while (index >= 0) {
          output += transformSseLine(buffer.slice(0, index));
          buffer = buffer.slice(index + 1);
          index = buffer.indexOf("\n");
        }
        controller.enqueue(encoder.encode(output));
        return;
      }
    },
    async cancel(reason) {
      await reader.cancel(reason);
    },
  });
}

export class ClixadProvider extends OAuthProvider {
  readonly name = "clixad";
  protected readonly refreshBufferMs = REFRESH_BUFFER_MS;

  protected exchange(
    refreshToken: string,
    _account: ProviderAccount
  ): Effect.Effect<RefreshedCredentials, ProviderCredentialFailureType> {
    const token = refreshToken.trim();
    if (!token) {
      return Effect.fail(
        new ProviderCredentialFailure({
          message: "Clixad access token is missing. Re-authenticate this account.",
          provider: this.name,
        })
      );
    }

    return Effect.gen({ self: this }, function* () {
      const response = yield* Effect.tryPromise({
        try: () =>
          this.transport.direct(`${API_BASE_URL}${WALLET_PATH}`, {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
              [CLIENT_HEADER_NAME]: CLIENT_HEADER,
              [AD_SURFACE_HEADER]: AD_SURFACE_TERMINAL,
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
            message: `clixad token check failed: ${response.status} ${body.slice(0, 1024)}`,
            provider: this.name,
            status: response.status,
          })
        );
      }

      return { accessToken: token, refreshToken: token, expiresAt: tokenExpiry() };
    });
  }

  makeRequest(request: ProviderRequest): Effect.Effect<Response, ProviderFailure> {
    const payload: Json = this.filterParams(request.body, SUPPORTED_CLIXAD);
    payload.model = this.upstream(Value.string(request.body.model));
    payload.stream = request.stream;

    return JSONPoster.withAuth({
      provider: this.name,
      fetchFn: this.transport.direct,
      url: `${API_BASE_URL}${CHAT_PATH}`,
      bearer: request.credentials,
      payload,
      stream: request.stream,
      headers: {
        [CLIENT_HEADER_NAME]: CLIENT_HEADER,
        [AD_SURFACE_HEADER]: AD_SURFACE_TERMINAL,
      },
      onStart: request.onResponseStart,
    }).pipe(Effect.flatMap((response) => this.normalizeResponse(response)));
  }

  private normalizeResponse(response: Response): Effect.Effect<Response, ProviderFailure> {
    if (response.status < 200 || response.status >= 300 || !response.body) return Effect.succeed(response);
    const type = response.headers.get("content-type") ?? "";
    if (type.includes("text/event-stream")) {
      const headers = new Headers(response.headers);
      headers.delete("content-length");
      return Effect.succeed(
        new Response(transformSse(response.body), {
          status: response.status,
          statusText: response.statusText,
          headers,
        })
      );
    }
    if (!type.includes("application/json")) return Effect.succeed(response);
    return Effect.tryPromise({
      try: async () => {
        const text = await response.text();
        const parsed = Value.parseJson(text);
        injectVisibleReasoning(parsed);
        const output = parsed === null ? text : JSON.stringify(parsed);
        const headers = new Headers(response.headers);
        headers.delete("content-length");
        return new Response(output, {
          status: response.status,
          statusText: response.statusText,
          headers,
        });
      },
      catch: (cause) => RequestFailure.transport(this.name, cause),
    });
  }
}
