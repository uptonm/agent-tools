import type { ApiConfig } from "@agent-tools/internal/api";

const SIGN_IN =
  /^(?:emailTokenUserAccountAuth|emailUserAccountAuthChallenge|googleUserAccountAuth|samlTokenUserAccountAuth|ssoUrlFromEmail|logout|logoutAllSessions|logoutOtherSessions|logoutSession|userRevokeAllSessions|userRevokeSession)$/;

const APP =
  /^(?:oauthApplication|oauthApplications|oauthApplicationArchive|oauthApplicationCreate|oauthApplicationRotateSecret|oauthApplicationRotateWebhookSecret|oauthApplicationUpdate|oauthApplicationCodingSessionTrustedSource)$/;

const WORKSPACE =
  /(?:ApiKey|AccessKey)$|^(?:organizationDelete|organizationDeleteChallenge|organizationCancelDelete)$/;

/** Sign-in, the OAuth app Agent Tools uses, and keys or deletes of the whole workspace. */
export const never: ApiConfig["never"] = ({ path }) => {
  const name = path.split("/").filter(Boolean).at(-1) ?? "";
  if (
    /^organizationDomain/i.test(name) ||
    ["organizationUpdate", "userUnlinkFromIdentityProvider"].includes(name)
  )
    return "can change how people sign in to the workspace";
  if (name === "airbyteIntegrationConnect")
    return "registers a key that can export private workspace data";
  if (SIGN_IN.test(name)) return "signs somebody in, or ends a sign-in";
  if (APP.test(name))
    return "the app that Agent Tools signs in with, or another OAuth app";
  if (WORKSPACE.test(name))
    return "a key for the whole workspace, or deleting the workspace";
  if (
    name === "authenticationSessions" ||
    name === "userSessions" ||
    name === "availableUsers"
  )
    return "sign-in sessions of the account";
  return undefined;
};
