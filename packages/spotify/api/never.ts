import type { ApiConfig } from "@agent-tools/internal/api";

/** The current Web API description contains none of the Accounts API calls. */
export const never: ApiConfig["never"] = ({ path }) =>
  /^\/(?:api\/token|authorize|oauth2|login)(?:\/|$)/.test(path)
    ? "Spotify sign-in or an account key"
    : undefined;
