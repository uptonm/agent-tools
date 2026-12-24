"use client";

import { useClerk } from "@clerk/nextjs";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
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
 * is when the owner has seen that already, has begun to type, or touches the page first.
 */
export function BackAgain() {
  const clerk = useClerk();
  const router = useRouter();
  const path = usePathname();
  const hasTyped = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Another page has other fields.
  useEffect(() => {
    hasTyped.current = false;
  }, [path]);

  useEffect(() => {
    if (!isOnAppleHomeScreen()) return;
    let leftAt: number | undefined;
    let isTouched = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function openNews(secondsAway: number) {
      const id = await findOwnId();
      if (!id) return;
      // The session from before the phone slept has run out.
      await clerk.session?.getToken({ skipCache: true });
      const news = await findNews(id, secondsAway);
      const isBusy = isTouched || hasTyped.current || document.hidden;
      if (!news || isBusy || news === location.pathname) return;
      noteJump();
      router.push(news);
    }
    function change() {
      clearTimeout(timer);
      if (document.hidden) {
        leftAt = Date.now();
        return;
      }
      if (leftAt === undefined) return;
      const secondsAway = Math.ceil((Date.now() - leftAt) / 1000);
      leftAt = undefined;
      isTouched = false;
      // Without an answer, the page stays as it is. That's no worse than before.
      timer = setTimeout(
        () => void openNews(secondsAway).catch(() => {}),
        PATIENCE_MS,
      );
    }
    const touch = () => {
      isTouched = true;
    };
    const type = () => {
      hasTyped.current = true;
    };
    document.addEventListener("visibilitychange", change);
    document.addEventListener("pointerdown", touch, true);
    document.addEventListener("input", type, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", change);
      document.removeEventListener("pointerdown", touch, true);
      document.removeEventListener("input", type, true);
    };
  }, [clerk, router]);
  return null;
}
