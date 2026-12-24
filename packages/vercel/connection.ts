import {
  AppRefused,
  type InstalledApp,
  type Values,
} from "@agent-tools/internal";
import { createAppClient, credentialOf } from "./client";
import { byHand } from "./connect";

/** Vercel's own limits for the two names. */
const LONGEST = { slug: 32, team: 48 };

/** The integration's name and the team's, as they are in Vercel's addresses. */
function namesIn({ slug = "", team = "" }: Values) {
  for (const [what, name, longest] of [
    ["integration", slug, LONGEST.slug],
    ["team", team, LONGEST.team],
  ] as const) {
    if (/^[a-z0-9][a-z0-9-]*$/.test(name) && name.length <= longest) continue;
    throw new AppRefused(
      `The ${what}'s slug has only small letters, digits and dashes, ${longest} at most.`,
    );
  }
  return { slug, team };
}

/**
 * This server's integration at Vercel, and the one team it's for. The
 * integration isn't listed in the marketplace, but others may be able to
 * install it. That's harmless: only an installation that comes back with a code
 * to a browser that just pressed Connect is saved, and only if Vercel says that
 * it's on this team.
 */
export const connection: InstalledApp = {
  kind: "installed",
  byHand,
  oldFields: Object.keys(byHand),
  pageNote:
    "Select Connect Account, then All Projects. If you pick only some, your agents don't see the others. If a window opens for this, wait until it closes by itself, then come back here. If there's no Connect Account, Agent Tools is still installed there, so remove it first. Vercel may then delete the environment variables that your agents added.",

  app: {
    fields: ["slug", "team", "clientId", "clientSecret"],
    // Vercel only gives a token to who has both, and a new one every hour.
    forTools: ["clientId", "clientSecret"],

    async check(app) {
      namesIn(app);
      await createAppClient(credentialOf(app)).check();
    },
  },

  /**
   * The integration's page in the team's dashboard. The address in Vercel's
   * docs, /integrations/<slug>/new, is a 404 for one that isn't listed, even
   * for its owner. Vercel sends the browser back to the address that the
   * integration was registered with.
   */
  async installPage(app, { state }) {
    const { slug, team } = namesIn(app);
    const query = new URLSearchParams({ state });
    return `https://vercel.com/${team}/~/integrations/${slug}?${query}`;
  },

  // From that page, Vercel comes back the way it does from its marketplace,
  // where its docs name no state. `find` refuses every other team.
  mayLeaveOutState: true,
  // "Redirect the user to the provided next URL to close the popup and continue."
  nextOrigin: "https://vercel.com",

  /** Vercel can't list an integration's installations. Only the code says where this one is. */
  async find(app, answer) {
    if (!answer?.code) return undefined;
    return createAppClient(credentialOf(app)).findInstallation(
      answer.code,
      answer.redirectUri,
      namesIn(app).team,
    );
  },

  // Vercel puts the user's team in it.
  managePage: "https://vercel.com/d?to=%2F%5Bteam%5D%2F%7E%2Fintegrations",
};
