import {
  AppRefused,
  type InstalledApp,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import type { AppCredential } from "./app-jwt";
import { type AppClient, createAppClient } from "./client";
import { appFields, REPOS_ON } from "./connect";
import { MOST_REPOS_ON } from "./repos-on";

export function credentialOf({ appId, privateKey }: Values): AppCredential {
  if (!appId || !privateKey) throw new Error("The GitHub App isn't complete.");
  return { appId, privateKey };
}

const clientOf = (app: Values) => createAppClient(credentialOf(app));

/**
 * GitHub lets only its owner install a private App, so an installation on the
 * owner's account is the owner's own. Anyone can install a public one, and
 * the ID that GitHub's redirect carries can be made up.
 *
 * To support public Apps, sign the user in with GitHub here and take only an
 * installation that `GET /user/installations` lists for them:
 * https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url
 */
async function refusePublicApp(client: AppClient, slug: string) {
  if (await client.isPublic(slug)) {
    throw new ToolError(
      "unauthorized",
      "This GitHub App is public, so anyone could have installed it. Make it private in its settings on GitHub, under Advanced, then connect again.",
    );
  }
}

export const connection: InstalledApp = {
  kind: "installed",

  app: {
    fields: Object.keys(appFields),
    forTools: ["appId", "privateKey"],

    async check(app) {
      if (!/^\d+$/.test(app.appId ?? "")) {
        throw new AppRefused("The App ID is a number.");
      }
      await clientOf(app).getApp();
    },
  },

  async installPage(app, { state }) {
    const { slug } = await clientOf(app).getApp();
    return `https://github.com/apps/${slug}/installations/new?state=${state}`;
  },

  async find(app) {
    const client = clientOf(app);
    const { slug, owner } = await client.getApp();
    await refusePublicApp(client, slug);
    const installations = await client.listInstallations();
    const installation = installations.find(
      ({ account }) => account?.id === owner.id,
    );
    return installation && { installationId: String(installation.id) };
  },

  managePage: "https://github.com/settings/installations",

  picks: {
    noun: "repo",
    field: REPOS_ON,
    most: MOST_REPOS_ON,
    async list(app, { installationId }) {
      if (!installationId) throw new Error("GitHub isn't connected.");
      const repos = await clientOf(app).listReachable(installationId);
      return repos.map((repo) => ({
        id: String(repo.id),
        name: repo.full_name,
        marks: repo.archived ? ["Archived"] : [],
      }));
    },
  },
};
