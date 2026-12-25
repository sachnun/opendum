import type { ReactNode } from "react";
import { useSearch } from "@tanstack/react-router";
import { useIsAuthenticated } from "~/lib/auth";
import { LoginScreen } from "~/components/auth/LoginScreen";

export function AuthGate(props: { children?: ReactNode }) {
  const authenticated = useIsAuthenticated();
  const search = useSearch({ strict: false }) as { redirect?: string; error?: string };
  if (!authenticated) return <LoginScreen redirect={search.redirect} error={search.error} />;
  return <>{props.children}</>;
}
