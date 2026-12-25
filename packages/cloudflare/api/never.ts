import type { ApiConfig } from "@agent-tools/internal/api";

const partsOf = (path: string) => path.split("/").filter(Boolean);

/** Account-wide API tokens, the user's own tokens, and every OAuth path. */
export const never: ApiConfig["never"] = ({ path }) => {
  const parts = partsOf(path);
  if (parts[0] === "user" && parts[1] === "tokens")
    return "A key to the whole account";
  if (parts[0] === "accounts" && parts[2] === "tokens")
    return "A key to the whole account";
  if (
    parts.some(
      (part) =>
        part === "oauth" ||
        part.startsWith("oauth_") ||
        part.startsWith("oauth-"),
    )
  )
    return "Signing in, or the app Agent Tools itself uses";
  return undefined;
};
