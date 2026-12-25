import { createRouter } from "@tanstack/react-router";
import { queryClient } from "~/lib/query-client";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  const router = createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    scrollRestoration: true,
    defaultPendingComponent: () => (
      <div className="opendum-loading" role="status" aria-label="Loading Opendum">
        <div className="opendum-loading__brand" aria-hidden="true">
          <span className="opendum-loading__mark">
            <span className="opendum-loading__pulse" />
            <span className="opendum-loading__dot" />
          </span>
          <span className="opendum-loading__wordmark">Opendum</span>
        </div>
      </div>
    ),
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
