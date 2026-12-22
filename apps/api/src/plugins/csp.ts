import type { HyperPlugin } from "@hyper/core";
import { csp } from "@hyper/csp";

const baseCsp = csp();

export const cspPlugin: HyperPlugin = baseCsp;

export function finalizeCsp(request: Request, response: Response): Response | Promise<Response> {
  const after = baseCsp.request?.after;
  if (!after) return response;
  const result = after({ req: request, ctx: {}, res: response });
  if (result instanceof Promise) return result.then(() => response);
  return response;
}
