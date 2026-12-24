import { ToolError } from "@agent-tools/internal";
import { clerkHosts } from "../auth/clerk";
import { homeBoxAddress } from "../db/home-box";
import { readSetup } from "../db/home-box-setups";
import { settings } from "../server/settings";

/**
 * The host names without which this server stops working: its own, Clerk's and
 * the home box's. Its own comes from the settings, because whoever sends a
 * request chooses its Host header. Throws rather than leave one out.
 *
 * Vercel gives the project's shortest custom production domain, or its
 * `.vercel.app` name when there's none. So this app must have only one custom
 * domain: a second one, if longer, wouldn't be in here.
 * https://vercel.com/docs/environment-variables/system-environment-variables
 */
export async function ownHosts(userId: string): Promise<string[]> {
  const own = settings().VERCEL_PROJECT_PRODUCTION_URL;
  if (!own || own.endsWith(".vercel.app")) {
    throw new ToolError(
      "internal",
      "This server doesn't know its own address, so it can't tell which DNS records it depends on. In the Vercel project's settings, under Environment Variables, turn on Enable access to System Environment Variables, and check that the project has its own domain. Then deploy again.",
    );
  }
  const forSigningIn = clerkHosts();
  const [homeBox, setup] = await Promise.all([
    homeBoxAddress(userId),
    readSetup(userId),
  ]);
  // Being set up right now. What's left of an old setup isn't needed.
  const isUnderway = setup?.made && (setup.isBusy || setup.keys);
  return [
    own,
    ...forSigningIn,
    ...(homeBox ? [new URL(homeBox).hostname] : []),
    ...(isUnderway ? [setup.made.hostname] : []),
  ];
}
