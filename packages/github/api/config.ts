import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";
import { bodySecret } from "./secrets";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/github/rest-api-description/969698b2f8d0d511d3ed208a3868d0772d4f5df6/descriptions/api.github.com/api.github.com.json",
  groups,
  group,
  never,
  bodySecret,
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/users/{username}/keys",
      reason: "GitHub publishes these public SSH keys for that user.",
    },
    {
      method: "GET",
      path: "/users/{username}/gpg_keys",
      reason: "GitHub publishes these public GPG keys for that user.",
    },
    {
      method: "GET",
      path: "/users/{username}/ssh_signing_keys",
      reason: "GitHub publishes these public SSH signing keys for that user.",
    },
  ],
  writeGets: [
    {
      method: "GET",
      path: "/repos/{owner}/{repo}/dependency-graph/sbom/generate-report",
      reason: "Starts a job to generate an SBOM report.",
    },
    {
      method: "GET",
      path: "/repos/{owner}/{repo}/pages/health",
      reason:
        "The first request starts a Pages DNS health check in the background.",
    },
  ],
};
