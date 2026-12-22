import { Effect } from "effect";
import { raise } from "@opendum/platform/raise";
import { createError } from "@hyper/core";
import { webOrigin, safePath, loginUrl } from "@opendum/api/web/lib/handoff";
import { sessionOf, mintAccessToken } from "@opendum/api/web/utils/session";

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

export default async function handoff(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const origin = webOrigin(query.get("to"));
  if (!origin) raise(createError({ status: 400, message: "Invalid web origin" }));

  const redirect = safePath(query.get("redirect"));
  const error = (query.get("error") ?? "").trim();

  if (error) return redirectTo(loginUrl(origin, { error, redirect }));

  const session = await Effect.runPromise(sessionOf(request).pipe(Effect.catch(() => Effect.succeed(null))));
  const sessionToken = session?.session?.token;
  if (!session?.user?.id || !sessionToken) {
    return redirectTo(loginUrl(origin, { error: "SessionExpired", redirect }));
  }

  const token = await Effect.runPromise(mintAccessToken(request));
  if (!token) return redirectTo(loginUrl(origin, { error: "SessionExpired", redirect }));

  return redirectTo(loginUrl(origin, { token, session: sessionToken, redirect }));
}
