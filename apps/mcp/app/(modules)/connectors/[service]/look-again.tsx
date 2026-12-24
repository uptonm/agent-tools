"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * Next to a Connect button. The service may finish in a window of its own, or
 * in another tab, and this page has to say so once the user is back.
 */
export function LookAgain() {
  const router = useRouter();
  useEffect(() => {
    const look = () => router.refresh();
    // Going back can show the page as it was left, with the button still at work.
    const startOver = ({ persisted }: PageTransitionEvent) => {
      if (persisted) location.reload();
    };
    window.addEventListener("focus", look);
    window.addEventListener("pageshow", startOver);
    return () => {
      window.removeEventListener("focus", look);
      window.removeEventListener("pageshow", startOver);
    };
  }, [router]);
  return null;
}
