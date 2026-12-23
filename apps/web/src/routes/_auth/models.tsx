import { createFileRoute } from "@tanstack/react-router";
import { ModelsPage } from "~/pages/ModelsPage";

export const Route = createFileRoute("/_auth/models")({
  component: ModelsPage,
});
