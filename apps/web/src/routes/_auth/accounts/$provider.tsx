import { createFileRoute } from "@tanstack/react-router";
import { ProviderPage } from "~/pages/ProviderPage";

export const Route = createFileRoute("/_auth/accounts/$provider")({
  component: ProviderRoute,
});

function ProviderRoute() {
  const { provider } = Route.useParams();
  return <ProviderPage provider={provider} />;
}
