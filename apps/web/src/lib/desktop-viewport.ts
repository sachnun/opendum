import { useEffect, useState } from "react";

export function useDesktopViewport(query = "(min-width: 768px)"): boolean {
  const [isDesktopViewport, setIsDesktopViewport] = useState(true);

  useEffect(() => {
    const mediaQuery = window.matchMedia(query);
    setIsDesktopViewport(mediaQuery.matches);
    const sync = (event: MediaQueryListEvent) => setIsDesktopViewport(event.matches);
    mediaQuery.addEventListener("change", sync);
    return () => {
      mediaQuery.removeEventListener("change", sync);
    };
  }, [query]);

  return isDesktopViewport;
}
