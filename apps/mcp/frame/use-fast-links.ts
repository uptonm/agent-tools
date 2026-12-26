import { useRouter } from "next/navigation";
import { startTransition, useCallback, useEffect, useOptimistic } from "react";
import { MODULES, type Module, NOTIFICATIONS } from "./modules";

const byPath = new Map(
  [...MODULES, NOTIFICATIONS].map((module) => [module.path, module]),
);

function localLink(event: Event): URL | undefined {
  const link =
    event.target instanceof Element && event.target.closest("a[href]");
  if (!(link instanceof HTMLAnchorElement)) return;
  if (link.target || link.hasAttribute("download")) return;
  const url = new URL(link.href);
  if (url.origin === location.origin && !url.pathname.startsWith("/api/")) {
    return url;
  }
}

/**
 * The design kit's links are plain ones, which load the whole page again. This
 * opens the ones to our own pages like Next's `Link` does.
 */
export function useFastLinks() {
  const router = useRouter();
  const [opening, setOpening] = useOptimistic<Module | undefined>(undefined);
  const navigate = useCallback(
    (href: string) => {
      const module = byPath.get(href);
      if (!module || href === location.pathname) {
        router.push(href);
        return;
      }
      startTransition(() => {
        setOpening(module);
        router.push(href);
      });
    },
    [router, setOpening],
  );
  useEffect(() => {
    function open(event: MouseEvent) {
      const isPlainClick =
        event.button === 0 &&
        !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
      if (event.defaultPrevented || !isPlainClick) return;
      const url = localLink(event);
      if (!url) return;
      const { pathname, search, hash } = url;
      const isHere =
        pathname === location.pathname && search === location.search && hash;
      if (isHere) return;
      event.preventDefault();
      navigate(pathname + search + hash);
    }
    function prepare(event: Event) {
      const url = localLink(event);
      if (!url || url.search || url.hash || url.pathname === location.pathname)
        return;
      if (byPath.has(url.pathname)) {
        // Warm the router's shell without running the page before navigation.
        router.prefetch(url.pathname, { kind: "shell" });
      }
    }
    document.addEventListener("click", open);
    document.addEventListener("pointerover", prepare);
    document.addEventListener("focusin", prepare);
    return () => {
      document.removeEventListener("click", open);
      document.removeEventListener("pointerover", prepare);
      document.removeEventListener("focusin", prepare);
    };
  }, [navigate, router]);
  return { navigate, opening };
}
