import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";

function forceScrollTop() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

export default function ScrollToTop() {
  const { pathname, search, hash, key } = useLocation();

  useLayoutEffect(() => {
    if (hash) return;

    forceScrollTop();
    // Re-assert top position on the next frame in case lazy-loaded routes swap layout height.
    const rafId = window.requestAnimationFrame(() => {
      forceScrollTop();
    });

    return () => window.cancelAnimationFrame(rafId);
  }, [pathname, search, hash, key]);

  return null;
}

