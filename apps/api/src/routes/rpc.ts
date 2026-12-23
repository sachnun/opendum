import { RPCHandler } from "@orpc/server/fetch";

import { router } from "@opendum/api/web/orpc/router";
import { notFound } from "@opendum/api/handlers/errors";

const handler = new RPCHandler(router);

export async function serveRpc(request: Request): Promise<Response> {
  const { matched, response } = await handler.handle(request, {
    prefix: "/rpc",
    context: { headers: request.headers, url: request.url },
  });

  if (!matched) return notFound();
  return response;
}
