import {
  readFields,
  selfSignedField,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import type { KumaLogin, KumaSettings } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "On your home network, such as http://192.168.1.5:3001.",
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
    help: "Reads versions other than 1.23 and 2.x too, which may give wrong answers. It never changes anything on those.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

const ofSignIn = (label: string) =>
  ({ label, kind: "secret", required: false, help: "Sign in." }) as const;

/** The token comes with the settings, or what was saved before only the token was. */
const signInValues = {
  accessToken: ofSignIn("sign-in"),
  username: ofSignIn("username"),
  password: ofSignIn("password"),
} as const;

/** What a sign-in needs of the settings. */
export const signInFields = ({ address = "", acceptSelfSigned }: Values) => ({
  address,
  acceptSelfSigned,
});

export interface KumaContext {
  /** Signed in when there is a user, because that shows the most. */
  readonly settings: KumaSettings;
  /** For what only a status page has. Falls back to `settings` without one. */
  pageSettings(slug?: string): KumaSettings;
}

export async function connect(context: ToolContext): Promise<KumaContext> {
  const { accessToken, username, password, ...saved } = await readFields(
    "uptime-kuma",
    { ...fields, ...signInValues },
    context,
  );
  const { address, acceptSelfSigned, statusPage } = saved;
  const server = { address, acceptSelfSigned };
  const page = (slug: string): KumaSettings => ({
    ...server,
    mode: "status-page",
    slug,
  });
  const oldLogin = username && password ? { username, password } : undefined;
  const login: KumaLogin | undefined = accessToken
    ? { token: accessToken }
    : oldLogin;
  const signedIn: KumaSettings | undefined = login && {
    ...server,
    mode: "signed-in",
    login,
    allowUntestedVersion: saved.allowUntestedVersion === "yes",
  };
  const settings = signedIn ?? (statusPage ? page(statusPage) : undefined);
  if (!settings) {
    throw new ToolError(
      "missing_key",
      "Uptime Kuma isn't connected. Sign in on the Connectors page, or enter the name of a public status page there.",
    );
  }
  return {
    settings,
    pageSettings: (slug = statusPage) => (slug ? page(slug) : settings),
  };
}
