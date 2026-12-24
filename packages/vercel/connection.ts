import {
  AppRefused,
  type InstalledApp,
  type Values,
} from "@agent-tools/internal";
import { createAppClient, credentialOf } from "./client";
import { byHand } from "./connect";

/** The integration's name in Vercel's addresses. */
function slugOf({ slug = "" }: Values): string {
  if (/^[a-z0-9][a-z0-9-]{0,31}$/.test(slug)) return slug;
  throw new AppRefused(
    "The integration's slug has only small letters, digits and dashes, 32 at most.",
  );
}

/**
 * This server's integration at Vercel. It isn't listed in the marketplace, but
 * anyone with its address can install it. That's harmless: only an
 * installation that comes back with a code and the state of this browser's own
 * Connect is saved.
 */
export const connection: InstalledApp = {
  kind: "installed",
  byHand,
  oldFields: Object.keys(byHand),
  pageNote:
    "Pick your team, then All Projects. If you pick only some, your agents don't see the others.",

  app: {
    fields: ["slug", "clientId", "clientSecret"],
    // Vercel only gives a token to who has both, and a new one every hour.
    forTools: ["clientId", "clientSecret"],

    async check(app) {
      slugOf(app);
      await createAppClient(credentialOf(app)).check();
    },
  },

  /** Vercel sends the browser back to the address that the integration was registered with. */
  async installPage(app, { state }) {
    const query = new URLSearchParams({ state });
    return `https://vercel.com/integrations/${slugOf(app)}/new?${query}`;
  },

  /** Vercel can't list an integration's installations. Only the code says where this one is. */
  async find(app, answer) {
    if (!answer?.code) return undefined;
    return createAppClient(credentialOf(app)).findInstallation(
      answer.code,
      answer.redirectUri,
    );
  },

  // Vercel puts the user's team in it.
  managePage: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fintegrations",
};
