import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";
import { secretField } from "./secrets";

export const config: ApiConfig = {
  url: "https://developer.ui.com/network/v11.1.65/openapi.json",
  groups,
  group,
  never,
  // A hotspot code and a bare VPN or RADIUS key don't match the common names.
  bodySecret: ({ path }, name) => secretField(path, name),
  ours: ours as ApiConfig["ours"],
};
