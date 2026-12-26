import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: "https://developer.ui.com/protect/v7.4.119/openapi.json",
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
};
