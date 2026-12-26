import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";
import { bodySecret } from "./secrets";

/** Every change in these groups has the group's word, also when it deletes. */
const oneWord = new Set([
  "vercel/access",
  "vercel/ai-rules",
  "vercel/firewall",
]);

export const config: ApiConfig = {
  url: "https://openapi.vercel.sh/",
  groups,
  group,
  never,
  bodySecret,
  input: (route, input) =>
    input.at === "body" && bodySecret(route, input.wireName ?? input.name)
      ? { ...input, secret: true }
      : input,
  careful: (route, tags) => {
    const name = group(route, tags);
    return oneWord.has(name)
      ? groups.find((each) => each.name === name)?.careful
      : undefined;
  },
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/v1/global-config/{edgeConfigId}/item/{edgeConfigItemKey}",
      reason:
        "The key is the lookup name for an Edge Config item. The API returns the stored item.",
    },
  ],
  readPosts: [
    {
      method: "POST",
      path: "/v2/sandboxes/sessions/{sessionId}/fs/read",
      reason: "only reads a file from the sandbox",
    },
  ],
  writeGets: [
    {
      method: "GET",
      path: "/v2/sandboxes/{name}",
      reason: "Resume can create a new sandbox session from a snapshot.",
    },
    {
      method: "GET",
      path: "/v2/sandboxes",
      reason:
        "Listing recovers overdue sandbox sessions before returning them.",
    },
  ],
};
