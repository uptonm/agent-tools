import {
  readFields,
  selfSignedField,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { type BeszelClient, createBeszelClient } from "./client";

export const fields = {
  address: {
    label: "address",
    kind: "setting",
    required: true,
    isAddress: true,
    help: "Of the Beszel hub on your home network, such as http://192.168.1.5:8090.",
  },
  acceptSelfSigned: selfSignedField,
} as const;

const ofSignIn = (label: string) =>
  ({ label, kind: "secret", required: false, help: "Sign in." }) as const;

/** The token comes with the settings, or what was saved before only the token was. */
const signInValues = {
  accessToken: ofSignIn("sign-in"),
  email: ofSignIn("email"),
  password: ofSignIn("password"),
} as const;

/** What a sign-in needs of the settings. */
export const signInFields = ({ address = "", acceptSelfSigned }: Values) => ({
  address,
  acceptSelfSigned,
});

export async function connect(context: ToolContext): Promise<BeszelClient> {
  const { accessToken, email, password, ...device } = await readFields(
    "beszel",
    { ...fields, ...signInValues },
    context,
  );
  if (accessToken) return createBeszelClient({ ...device, token: accessToken });
  if (email && password) {
    return createBeszelClient({ ...device, email, password });
  }
  throw new ToolError(
    "missing_key",
    "Beszel isn't connected. Sign in on the Connectors page.",
  );
}
