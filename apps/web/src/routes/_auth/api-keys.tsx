import { createFileRoute } from "@tanstack/react-router";
import { ApiKeysPage } from "~/pages/ApiKeysPage";

export const Route = createFileRoute("/_auth/api-keys")({
  component: ApiKeysPage,
});
