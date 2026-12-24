import { ExternalLinkButton, InlineAlert } from "@agent-tools/design-kit";
import type { SavedSetup } from "../../../db/home-box-setups";

/** Shown while a setup's sign-in at Cloudflare may still be active, because that setup didn't see it end. */
export function OpenSignIn({ last }: { last: SavedSetup | undefined }) {
  // While it runs, it's still in use.
  if (!last?.openSignIn || last.isBusy) return null;
  const { endsAt } = last.openSignIn;
  return (
    <InlineAlert
      tone="warning"
      title="A setup's sign-in at Cloudflare may still be active."
      actions={
        <ExternalLinkButton href="https://dash.cloudflare.com/profile/access-management/authorization">
          End it on Cloudflare
        </ExternalLinkButton>
      }
    >
      Nobody has it any more.
      {endsAt && ` It runs out by itself at ${endsAt}.`}
    </InlineAlert>
  );
}
