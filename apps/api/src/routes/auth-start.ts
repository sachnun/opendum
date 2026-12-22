import { raise } from "@opendum/platform/raise";
import { createError } from "@hyper/core";
import { z } from "zod";

import { createAuth } from "@opendum/api/web/auth";
import { handoffUrl, webOrigin, safePath } from "@opendum/api/web/lib/handoff";
import { requestOrigin } from "@opendum/api/web/lib/request-origin";

const providerSchema = z.enum(["github", "google"]);

export default async function start(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const target = webOrigin(query.get("to"));
  if (!target) raise(createError({ status: 400, message: "Invalid web origin" }));

  const provider = providerSchema.safeParse((query.get("provider") ?? "").trim() || undefined);
  if (!provider.success) raise(createError({ status: 400, message: "Unsupported sign in provider" }));

  const baseUrl = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "") || requestOrigin(request);
  const callbackURL = handoffUrl(baseUrl, { to: target, redirect: safePath(query.get("redirect")) });

  const { headers, response } = await createAuth(undefined, { baseURL: baseUrl }).api.signInSocial({
    body: { provider: provider.data, callbackURL },
    returnHeaders: true,
  });

  if (!response?.url) raise(createError({ status: 502, message: "Failed to start sign in" }));

  const redirect = new Response(null, { status: 302, headers: { location: response.url } });
  for (const cookie of headers.getSetCookie()) {
    redirect.headers.append("set-cookie", cookie);
  }

  return redirect;
}
