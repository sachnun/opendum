import { Effect } from "effect";
import { identityService } from "@opendum/api/web/utils/session";

export async function serveAuth(request: Request): Promise<Response> {
  const identity = await Effect.runPromise(identityService());
  return identity.auth.handler(request);
}
