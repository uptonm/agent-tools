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
        "The path names a Global Config item, not a credential. The answer is that item.",
    },
  ],
};
