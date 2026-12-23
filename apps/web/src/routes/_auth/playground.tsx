import { createFileRoute } from "@tanstack/react-router";
import { PlaygroundPage } from "~/pages/PlaygroundPage";
import type { PlaygroundQuery } from "~/lib/playground";

export const Route = createFileRoute("/_auth/playground")({
  validateSearch: (search: Record<string, unknown>): PlaygroundQuery => search as PlaygroundQuery,
  component: PlaygroundRoute,
});

function PlaygroundRoute() {
  const search = Route.useSearch();
  return <PlaygroundPage search={search} />;
}
