import {
  type InstalledApp,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import type { AppCredential } from "./app-jwt";
import { type AppClient, convertManifestCode, createAppClient } from "./client";
import { appFields } from "./connect";
import { createManifest } from "./manifest";

function credentialOf({ appId, privateKey }: Values): AppCredential {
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
    fields: appFields,
    forTools: ["appId", "privateKey"],

    steps: ({ connected }) => [
      {
        text: "Select Edit next to the App, and copy its App ID.",
        link: "https://github.com/settings/apps",
        hasSecret: false,
      },
      {
        text: "Optional: on the same page, enter this as the Setup URL. GitHub then sends people back here after they install the App.",
        copy: connected,
        hasSecret: false,
      },
      {
        text: "On the same page, open Credentials, then Key pairs, and select New key. GitHub downloads a .pem file, once.",
        hasSecret: true,
      },
      {
        text: "Enter both here. Then delete the downloaded file.",
        hasSecret: true,
      },
    ],

    async check(app) {
      if (!/^\d+$/.test(app.appId ?? "")) {
        throw new ToolError("invalid_input", "The App ID is a number.");
      }
      await clientOf(app).getApp();
    },

    creation: {
      form: ({ state, ...addresses }) => ({
        action: `https://github.com/settings/apps/new?state=${state}`,
        inputs: { manifest: JSON.stringify(createManifest(addresses)) },
      }),
      async claim(code) {
        const { id, pem } = await convertManifestCode(code);
        return { appId: String(id), privateKey: pem };
      },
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
};
