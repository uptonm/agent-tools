import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import ours from "./ours.json";
import { secretField } from "./secrets";

export const config: ApiConfig = {
  url: "https://developer.ui.com/protect/v7.4.119/openapi.json",
  groups,
  group,
  never,
  // Protect names arm and disarm PINs pin_code and pin_codes. Stream and
  // alarm-webhook addresses are credentials even when nested in objects.
  bodySecret: ({ path }, name) => secretField(path, name),
  ours: ours as ApiConfig["ours"],
};
