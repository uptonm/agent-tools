"use client";

import { Button } from "@agent-tools/design-kit";
import { useAuth, useClerk } from "@clerk/nextjs";
import { useEffect, useState } from "react";
import { LonePage } from "../../design/lone-page";

/** Longer than Clerk's script needs, even on a slow phone. */
const PATIENCE_MS = 15_000;

/**
 * Gets a fresh session from Clerk, and goes on. A request from a script says
 * which site it comes from, so this session does too.
 */
export function Renew({
  page,
  markedPage,
  firstStep,
}: {
  page: string;
  markedPage: string;
  firstStep: "asking" | "renewing" | "failed";
}) {
  const clerk = useClerk();
  const { isLoaded, isSignedIn } = useAuth();
  const [step, setStep] = useState(firstStep);

  useEffect(() => {
    if (step !== "renewing") return;
    const timer = setTimeout(() => setStep("failed"), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (!isLoaded || step !== "renewing") return;
    if (!isSignedIn) {
      // Clerk's own function for this puts the way back after a "#", where our
      // sign-in page doesn't look. Clerk's server does it like this.
      const signInPage = new URL(clerk.buildSignInUrl());
      signInPage.hash = "";
      signInPage.searchParams.set(
        "redirect_url",
        new URL(page, location.href).href,
      );
      location.replace(signInPage);
      return;
    }
    async function renew() {
      const token = await clerk.session?.getToken({ skipCache: true });
      if (!token) throw new Error("Clerk has no session.");
      // Clerk may leave a tab in the background without it.
      if (document.cookie.includes(token)) location.replace(markedPage);
    }
    const tryIt = () => void renew().catch(() => setStep("failed"));
    tryIt();
    window.addEventListener("focus", tryIt);
    return () => window.removeEventListener("focus", tryIt);
  }, [isLoaded, isSignedIn, clerk, page, markedPage, step]);

  if (step === "renewing") {
    return (
      <LonePage
        title="One moment"
        description={<span role="status">Signing you in to Agent Tools.</span>}
      />
    );
  }
  if (step === "asking") {
    return (
      <LonePage
        icon="lock"
        title="Sign in to Agent Tools"
        description="You came here with a sign-in from another site. It doesn't count here."
      >
        <Button
          variant="primary"
          size="touch"
          block
          onClick={() => setStep("renewing")}
        >
          Sign in here
        </Button>
      </LonePage>
    );
  }
  return (
    <LonePage
      icon="alert"
      tone="danger"
      title="Signing in didn't work"
      description="Agent Tools can't tell that you signed in here. Sign out, then sign in again. If that doesn't help, try again in a few minutes."
    >
      <Button
        variant="primary"
        size="touch"
        block
        onClick={() => void clerk.signOut({ redirectUrl: "/" })}
      >
        Sign out
      </Button>
    </LonePage>
  );
}
