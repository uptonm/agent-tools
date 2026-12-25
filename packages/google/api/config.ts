import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://www.googleapis.com/discovery/v1/apis/gmail/v1/rest",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  safe: [
    {
      method: "GET",
      path: "/drive/v3/changes/startPageToken",
      reason: "A page token for listing later changes, not a secret.",
    },
  ],
};
