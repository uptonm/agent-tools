import type { ApiConfig } from "@agent-tools/internal/api";
import { group, groups } from "./groups";
import { never } from "./never";
import source from "./openapi.json";
import ours from "./ours.json";

export const config: ApiConfig = {
  url: source.externalDocs.url,
  groups,
  group,
  never,
  ours: ours as ApiConfig["ours"],
  readPosts: Object.keys(source.paths)
    .filter((path) => path.split("/").at(-1)?.startsWith("Get"))
    .map((path) => ({
      method: "POST",
      path,
      reason:
        "This Sonos Get action reads the speaker over SOAP, which uses POST.",
    })),
};
