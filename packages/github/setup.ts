import type { ToolContext } from "@agent-tools/internal";
import type { AppCredential } from "./app-jwt";
import { convertManifestCode, createGithubClient } from "./client";
import { connect } from "./connect";
import { getInstallation } from "./operations/get-installation";
import { PERMISSIONS } from "./permissions";

/** For the Connectors page: making an App, or using one that exists. */

interface Addresses {
  /** Where the hosted app lives. */
  home: string;
  /** Where GitHub goes once the App is made. */
  created: string;
  /** Where GitHub goes once the App is installed. */
  installed: string;
}

/** Everything GitHub needs to make the App with one button. */
export function createManifest({ home, created, installed }: Addresses) {
  // Names are unique across GitHub, so `agent-tools` alone is taken.
  const suffix = crypto.randomUUID().slice(0, 6);
  return {
    name: `agent-tools-${suffix}`,
    url: home,
    // GitHub wants an address even for a webhook that is off.
    hook_attributes: { url: home, active: false },
    redirect_url: created,
    setup_url: installed,
    public: false,
    default_permissions: PERMISSIONS,
  };
}

/** Swaps the one-time code GitHub sends back for the new App. */
export async function claimCreatedApp(code: string) {
  const { id, pem, slug } = await convertManifestCode(code);
  const credential: AppCredential = { appId: String(id), privateKey: pem };
  return { credential, slug };
}

/** Throws a ToolError unless GitHub accepts the ID and the key together. */
export async function checkApp(credential: AppCredential): Promise<void> {
  await createGithubClient(credential).findInstallation();
}

/** What the saved App can reach, with one page of its repos. */
export async function describeApp(context: ToolContext, page: number) {
  const { client } = await connect(context);
  return getInstallation(client, page);
}

/** Where the owner picks the repos. GitHub hands `state` back afterwards. */
export const installUrl = (slug: string, state: string) =>
  `https://github.com/apps/${slug}/installations/new?state=${state}`;
