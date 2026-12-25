import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/github/rest-api-description/969698b2f8d0d511d3ed208a3868d0772d4f5df6/descriptions/api.github.com/api.github.com.json",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/users/{username}/keys",
      reason: "Public SSH keys that GitHub already shows on the user's page.",
    },
    {
      method: "GET",
      path: "/users/{username}/gpg_keys",
      reason: "Public GPG keys that GitHub already shows on the user's page.",
    },
    {
      method: "GET",
      path: "/users/{username}/ssh_signing_keys",
      reason:
        "Public SSH signing keys that GitHub already shows on the user's page.",
    },
  ],
};
