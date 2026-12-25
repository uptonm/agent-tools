"use client";

import { useClerk } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { findNews } from "./notifications/actions";
import { noteJump } from "./notifications/jump";
import { findOwnId, isOnAppleHomeScreen } from "./notifications/this-browser";

/** When a tap does open its page, it's under way by then. */
const PATIENCE_MS = 500;

/**
 * For an app on the Home Screen of an iPhone or iPad. When it slept in the
 * background, a tap on a notification can bring it back as it was left, instead
 * of opening the notification's page: https://bugs.webkit.org/show_bug.cgi?id=268797
 *
 * So when the app comes back, this opens what came meanwhile. It stays where it
 * is when the owner has seen that already, has begun to type, or uses the page first.
 */
export function BackAgain() {
  const clerk = useClerk();
  const router = useRouter();
  const path = usePathname();
  const hasTyped = useRef(false);
  const [hasOpened, setHasOpened] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another page has other fields.
  useEffect(() => {
    hasTyped.current = false;
  }, [path]);

  useEffect(() => {
    if (!isOnAppleHomeScreen()) return;
    let leftAt: number | undefined;
    let isInUse = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function openNews(secondsAway: number) {
      const id = await findOwnId();
      if (!id) return;
      // The session from before the phone slept has run out.
      await clerk.session?.getToken({ skipCache: true });
      const news = await findNews(id, secondsAway);
      const isBusy = isInUse || hasTyped.current || document.hidden;
      if (!news || isBusy) return;
      noteJump();
      // The page that's there is from before.
      if (news === location.pathname) router.refresh();
      else router.push(news);
      setHasOpened(true);
    }
    function change() {
      clearTimeout(timer);
      if (document.hidden) {
        leftAt = Date.now();
        setHasOpened(false);
        return;
      }
      if (leftAt === undefined) return;
      const secondsAway = Math.ceil((Date.now() - leftAt) / 1000);
      leftAt = undefined;
      isInUse = false;
      // Without an answer, the page stays as it is. That's no worse than before.
      timer = setTimeout(
        () => void openNews(secondsAway).catch(() => {}),
        PATIENCE_MS,
      );
    }
    const use = () => {
      isInUse = true;
    };
    const type = () => {
      hasTyped.current = true;
    };
    document.addEventListener("visibilitychange", change);
    document.addEventListener("pointerdown", use, true);
    document.addEventListener("keydown", use, true);
    document.addEventListener("input", type, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", change);
      document.removeEventListener("pointerdown", use, true);
      document.removeEventListener("keydown", use, true);
      document.removeEventListener("input", type, true);
    };
  }, [clerk, router]);
  // Two requests can have the same title, and then a screen reader says nothing by itself.
  return (
    <p role="status" className="ls-sr">
      {hasOpened && "This came while you were away."}
    </p>
  );
}
