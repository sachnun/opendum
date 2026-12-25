import { Outlet, createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "~/components/auth/AuthGate";
import { WebLayout } from "~/layouts/WebLayout";

export const Route = createFileRoute("/_auth")({
  component: AuthLayout,
});

function AuthLayout() {
  return (
    <AuthGate>
      <WebLayout>
        <Outlet />
      </WebLayout>
    </AuthGate>
  );
}
