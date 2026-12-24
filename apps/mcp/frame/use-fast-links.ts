import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * The design kit's links are plain ones, which load the whole page again. This
 * opens the ones to our own pages like Next's `Link` does.
 */
export function useFastLinks(): void {
  const router = useRouter();
  useEffect(() => {
    function open(event: MouseEvent) {
      const isPlainClick =
        event.button === 0 &&
        !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
      if (event.defaultPrevented || !isPlainClick) return;
      const link = event.target instanceof Element && event.target.closest("a");
      if (!link || link.target || link.hasAttribute("download")) return;
      const { origin, pathname, search, hash } = new URL(
        link.href,
        location.href,
      );
      const isPage =
        origin === location.origin && !pathname.startsWith("/api/");
      const isHere =
        pathname === location.pathname && search === location.search && hash;
      if (!isPage || isHere) return;
      event.preventDefault();
      router.push(pathname + search + hash);
    }
    document.addEventListener("click", open);
    return () => document.removeEventListener("click", open);
  }, [router]);
}
