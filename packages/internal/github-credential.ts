import { z } from "zod";

export const githubCredentialSchema = z.object({
  route: z.enum([
    "GitHub App installation",
    "Personal access token",
    "Retired",
  ]),
  state: z.enum(["usable", "unchecked", "blocked"]),
  reason: z.string(),
});

export type GitHubCredential = z.output<typeof githubCredentialSchema>;

export const GITHUB_PAT_SCOPES =
  "notifications, user, codespace, project, read:packages, write:packages, delete:packages, repo";

export const NEEDS_GITHUB_PAT = `Needs GitHub PAT. In GitHub Settings → Developer settings → Personal access tokens → Tokens (classic), choose Generate new token (classic) and select ${GITHUB_PAT_SCOPES}. Then open Connectors → GitHub → Personal access token → Add token. Use the name Agent Tools dual auth and an expiration of 30 days or less.`;

export const REPLACE_GITHUB_PAT = `Open Connectors → GitHub → Personal access token → Replace token. Use a new classic token with these scopes — ${GITHUB_PAT_SCOPES}. Use the name Agent Tools dual auth and an expiration of 30 days or less.`;

export const githubTokenObservation = z.enum([
  "accepted",
  "rejected",
  "missing_scope",
  "target_missing",
  "forbidden",
  "sso",
  "rate_limit_403",
  "rate_limit_429",
]);
export type GitHubTokenObservation = z.output<typeof githubTokenObservation>;

/** Fixed messages for credential-relevant outcomes. Never save GitHub bodies or headers. */
export const githubNotificationRefusals = {
  rejected: {
    code: "unauthorized",
    reason: `GitHub rejected the token (HTTP 401). ${REPLACE_GITHUB_PAT}`,
  },
  missing_scope: {
    code: "unauthorized",
    reason: `GitHub reported that the token lacks the notifications scope (HTTP 403). ${REPLACE_GITHUB_PAT}`,
  },
  target_missing: {
    code: "not_found",
    reason:
      "GitHub could not find the repository for this token (HTTP 404). Check the repository name and whether the account that created the token can open it on GitHub.",
  },
  forbidden: {
    code: "not_allowed",
    reason:
      "GitHub refused the notifications read (HTTP 403). Check the token’s notifications scope, the token owner’s access to this repository, and whether the organization allows classic tokens.",
  },
  sso: {
    code: "not_allowed",
    reason:
      "GitHub requested organization SSO authorization for the notifications read (HTTP 403). Check Configure SSO for this token in GitHub Settings → Developer settings → Personal access tokens → Tokens (classic).",
  },
  rate_limit_403: {
    code: "rate_limited",
    reason:
      "GitHub rate-limited the notifications read (HTTP 403). Wait for the GitHub rate limit to reset, then try again.",
  },
  rate_limit_429: {
    code: "rate_limited",
    reason:
      "GitHub rate-limited the notifications read (HTTP 429). Wait for the GitHub rate limit to reset, then try again.",
  },
} as const satisfies Record<
  Exclude<GitHubTokenObservation, "accepted">,
  { code: string; reason: string }
>;
