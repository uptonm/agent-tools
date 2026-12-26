import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://github.com/home-assistant/contributors.home-assistant.io/blob/7e756f322df106f32ae6646adbec82b367c77bb5/src/content/docs/core/internals/rest-api.md",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  readPosts: [
    {
      method: "POST",
      path: "/api/config/core/check_config",
      reason: "Validates configuration and reports errors without applying it.",
    },
  ],
};
