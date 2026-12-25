import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import { parentRoute } from "~/lib/routes";

export function NotFoundPage() {
  const navigate = useNavigate();

  useEffect(() => {
    const path = window.location.pathname;
    const parent = parentRoute(path);
    if (parent !== path) {
      void navigate({ to: parent as never, replace: true });
      return;
    }

    const query = Object.fromEntries(new URLSearchParams(window.location.search));
    void navigate({ to: "/", search: query as never, replace: true });
  }, [navigate]);

  return <div />;
}

export default NotFoundPage;
