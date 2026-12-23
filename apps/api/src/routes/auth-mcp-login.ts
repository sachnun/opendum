import { raise } from "@opendum/platform/raise";
import { createError } from "@hyper/core";

import { createAuth, type AuthInstance } from "@opendum/api/web/auth";
import { requestOrigin } from "@opendum/api/web/lib/request-origin";

type CreateAuth = (baseURL: string) => AuthInstance;

const defaultCreateAuth: CreateAuth = (baseURL) => createAuth(undefined, { baseURL });

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

export default async function mcpLogin(request: Request, create: CreateAuth = defaultCreateAuth): Promise<Response> {
  const url = new URL(request.url);
  if (!url.search || url.search === "?") raise(createError({ status: 400, message: "Missing authorization request" }));

  const baseUrl = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "") || requestOrigin(request);
  const authorizeUrl = new URL("/api/auth/oauth2/authorize", baseUrl);
  authorizeUrl.search = url.search;

  const auth = create(baseUrl);
  const prompt = (url.searchParams.get("prompt") ?? "").split(/\s+/).filter(Boolean);
  const forced = prompt.includes("login") || prompt.includes("create");
  if (!forced) {
    const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
    if (session?.user) return redirectTo(authorizeUrl.toString());
  }

  const { headers, response } = await auth.api.signInSocial({
    body: { provider: "google", callbackURL: authorizeUrl.toString() },
    returnHeaders: true,
  });
  if (!response?.url) raise(createError({ status: 502, message: "Failed to start sign in" }));

  const redirect = redirectTo(response.url);
  for (const cookie of headers.getSetCookie()) {
    redirect.headers.append("set-cookie", cookie);
  }
  return redirect;
}
