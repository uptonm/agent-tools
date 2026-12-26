import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://developer.spotify.com/reference/web-api/open-api-schema.yaml",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
};
