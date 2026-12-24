import type { SavedSetup } from "../../../db/home-box-setups";

/** Shown while a setup's sign-in at Cloudflare may still be active, because that setup didn't see it end. */
export function OpenSignIn({ last }: { last: SavedSetup | undefined }) {
  // While it runs, it's still in use.
  if (!last?.openSignIn || last.isBusy) return null;
  const { endsAt } = last.openSignIn;
  return (
    <p role="alert">
      <strong>A setup's sign-in at Cloudflare may still be active.</strong>{" "}
      Nobody has it any more.
      {endsAt && ` It runs out by itself at ${endsAt}.`}{" "}
      <a href="https://dash.cloudflare.com/profile/access-management/authorization">
        End it on Cloudflare ↗
      </a>
    </p>
  );
}
