import type { ApiConfig } from "@agent-tools/internal/api";

/** The official Network description has no sign-in and no account-wide key. */
export const never: ApiConfig["never"] = ({ path }) =>
  /\/(login|oauth|authorize|api-keys?)(\/|$)/i.test(path)
    ? "UniFi sign-in or an account key"
    : undefined;
