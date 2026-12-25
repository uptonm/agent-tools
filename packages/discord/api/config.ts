import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://raw.githubusercontent.com/discord/discord-api-spec/860a27080be053cf05dc1a7f810eec5e0631ef43/specs/openapi.json",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
};
