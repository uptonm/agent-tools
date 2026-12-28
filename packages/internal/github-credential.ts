import { z } from "zod";

export const githubCredentialSchema = z.object({
  route: z.enum(["GitHub App installation", "Personal access token"]),
  state: z.enum(["usable", "unchecked", "blocked"]),
  reason: z.string(),
});

export type GitHubCredential = z.output<typeof githubCredentialSchema>;

export const NEEDS_GITHUB_PAT =
  "Needs GitHub PAT. In GitHub Settings → Developer settings → Personal access tokens → Tokens (classic), choose Generate new token (classic). Set the token to expire in 30 days or less and select only notifications. Then open Connectors → GitHub → Personal access token → Add token.";

export const REPLACE_GITHUB_PAT =
  "Open Connectors → GitHub → Personal access token → Replace token. Use a new classic token with only notifications and an expiry of 30 days or less.";

export const githubTokenObservation = z.enum([
  "accepted",
  "rejected",
  "missing_scope",
]);
export type GitHubTokenObservation = z.output<typeof githubTokenObservation>;
