import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://openapi.vercel.sh/",
  groups,
  group,
  never,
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
    {
      method: "POST",
      path: "/v1/integrations/configuration/resolve",
      reason: "only looks up the installation of a token",
    },
    {
      method: "POST",
      path: "/v1/registrar/domains/search",
      reason: "only looks up whether a domain can be bought",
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
