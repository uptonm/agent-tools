import {
  readFields,
  selfSignedField,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import type { KumaSettings } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "On your home network, such as http://192.168.1.5:3001.",
  },
  username: {
    label: "username",
    kind: "setting",
    required: false,
    help: "To sign in and see every monitor live. Leave it and the password empty to read only the public status page.",
  },
  password: {
    label: "password",
    kind: "secret",
    required: false,
    help: "That user's password. The user can't have two-factor sign-in.",
  },
  statusPage: {
    label: "status page",
    kind: "setting",
    required: false,
    help: "The page's name in its address: home, for /status/home. Needed without a sign-in, and for incidents.",
  },
  allowUntestedVersion: {
    label: "allow an untested version",
    kind: "switch",
    required: false,
    help: "Signs in to versions other than 1.23 too, which may give wrong answers.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

export interface KumaContext {
  /** Signed in when there is a user, because that shows the most. */
  readonly settings: KumaSettings;
  /** For what only a status page has. Falls back to `settings` without one. */
  pageSettings(slug?: string): KumaSettings;
}

export async function connect(context: ToolContext): Promise<KumaContext> {
  const saved = await readFields("uptime-kuma", fields, context);
  const { address, acceptSelfSigned, username, password, statusPage } = saved;
  if (Boolean(username) !== Boolean(password)) {
    throw new ToolError(
      "missing_key",
      "Uptime Kuma needs both a username and a password to sign in. Add the other on the Connectors page.",
    );
  }

  const server = { address, acceptSelfSigned };
  const page = (slug: string): KumaSettings => ({
    ...server,
    mode: "status-page",
    slug,
  });
  const signedIn: KumaSettings | undefined =
    username && password
      ? {
          ...server,
          mode: "signed-in",
          username,
          password,
          allowUntestedVersion: saved.allowUntestedVersion === "yes",
        }
      : undefined;
  const settings = signedIn ?? (statusPage ? page(statusPage) : undefined);
  if (!settings) {
    throw new ToolError(
      "missing_key",
      "Uptime Kuma needs a username and password, or the name of a public status page. Add one on the Connectors page.",
    );
  }
  return {
    settings,
    pageSettings: (slug = statusPage) => (slug ? page(slug) : settings),
  };
}
