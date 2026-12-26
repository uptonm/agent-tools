import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/linear/linear/aacef3137086c3c57fd854227919e997e58f62dc/packages/sdk/src/schema.graphql",
  groups,
  group,
  never,
  input: ({ path }, input) =>
    path.startsWith("/mutation/") &&
    (/^(?:code|oAuthCode|codeVerifier|secret)$/i.test(input.name) ||
      (path.startsWith("/mutation/webhook") && input.name === "url"))
      ? { ...input, secret: true }
      : input,
  bodySecret: ({ path }, name) =>
    path.startsWith("/mutation/") &&
    (/^(?:code|oAuthCode|codeVerifier)$/i.test(name) ||
      (path.startsWith("/mutation/webhook") &&
        (name === "url" || name === "secret")) ||
      (path === "/mutation/pushSubscriptionCreate" &&
        (name === "data" || name === "encryptionKey")) ||
      (path === "/mutation/emailUnsubscribe" && name === "token")),
  careful: ({ path }) => {
    if (path.endsWith("/createCsvExportReport"))
      return "Emails a workspace export";
    if (path.endsWith("/contactCreate")) return "Sends to Linear support";
    if (
      /\/(?:issue|document)(?:share|unshare)$|\/resendOrganizationInvite/i.test(
        path,
      )
    )
      return "Changes who gets in";
    if (path.endsWith("/integrationGitlabRotate"))
      return "Rotates the integration token";
    if (path.endsWith("/integrationGitlabUpdateToken"))
      return "Replaces the integration token";
    if (path.endsWith("/integrationGitlabUpdateRotationSettings"))
      return "Changes token rotation";
    if (path.endsWith("/integrationGithubConnect"))
      return "Can replace the integration";
    return undefined;
  },
  ours: ours as ApiConfig["ours"],
  writeGets: [
    {
      method: "GET",
      path: "/query/pushSubscriptionTest",
      reason: "Queues a test notification for the signed-in user.",
    },
  ],
};
