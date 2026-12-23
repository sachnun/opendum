import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { applyHandoff } from "~/lib/auth";

export function AuthCallbackPage() {
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = params.get("token") ?? "";
    const session = params.get("session") ?? "";
    const redirect = params.get("redirect");

    window.history.replaceState(null, "", window.location.pathname);

    if (!token || !session) {
      void navigate({ to: "/", search: { error: "SessionExpired" }, replace: true });
      return;
    }

    applyHandoff({ access: token, session });

    const target = redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : "/";
    void navigate({ to: target as never, replace: true });
  }, [navigate]);

  return (
    <div className="flex h-dvh items-center justify-center bg-background font-mono text-sm text-muted-foreground">
      Signing you in...
    </div>
  );
}

export default AuthCallbackPage;
