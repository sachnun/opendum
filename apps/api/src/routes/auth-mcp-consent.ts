import { raise } from "@opendum/platform/raise";
import { createError } from "@hyper/core";

import { createAuth, type AuthInstance } from "@opendum/api/web/auth";
import { requestOrigin } from "@opendum/api/web/lib/request-origin";

type CreateAuth = (baseURL: string) => AuthInstance;

const defaultCreateAuth: CreateAuth = (baseURL) => createAuth(undefined, { baseURL });

function redirectTo(location: string): Response {
  return new Response(null, { status: 302, headers: { location } });
}

export default async function mcpConsent(request: Request, create: CreateAuth = defaultCreateAuth): Promise<Response> {
  const url = new URL(request.url);
  const query = url.search ? url.search.substring(1) : "";
  if (!query) raise(createError({ status: 400, message: "Missing authorization request" }));

  const baseUrl = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "") || requestOrigin(request);
  const auth = create(baseUrl);
  const consentUrl = new URL("/api/auth/oauth2/consent", baseUrl);
  const cookie = request.headers.get("cookie");
  const response = await auth.handler(
    new Request(consentUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify({ accept: true, oauth_query: query }),
    })
  );

  if (!response.ok) {
    const loginUrl = new URL("/api/auth/mcp-login", baseUrl);
    loginUrl.search = url.search;
    return redirectTo(loginUrl.toString());
  }

  const body = (await response.json()) as { redirect?: boolean; url?: string };
  if (!body.redirect || !body.url) raise(createError({ status: 502, message: "Failed to complete sign in" }));
  return redirectTo(body.url);
}
