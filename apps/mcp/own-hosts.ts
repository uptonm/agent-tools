import { ToolError } from "@agent-tools/internal";
import { clerkHosts } from "./auth/clerk";
import { homeBoxAddress } from "./db/home-box";
import { settings } from "./settings";

/**
 * The host names without which this server stops working: its own, Clerk's and
 * the home box's. Its own comes from the settings, because whoever sends a
 * request chooses its Host header. Throws rather than leave one out.
 */
export async function ownHosts(userId: string): Promise<string[]> {
  const own = settings().VERCEL_PROJECT_PRODUCTION_URL;
  if (!own) {
    throw new ToolError(
      "internal",
      "This server doesn't know its own address, so it can't tell which DNS records it depends on. In the Vercel project's settings, under Environment Variables, turn on Automatically expose System Environment Variables, then deploy again.",
    );
  }
  const homeBox = await homeBoxAddress(userId);
  return [
    own,
    ...clerkHosts(),
    ...(homeBox ? [new URL(homeBox).hostname] : []),
  ];
}
