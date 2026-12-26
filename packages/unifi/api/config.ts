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

/** A broadcast deletion always uses the official API's default safety checks. */
export function prepareSource(source: string): string {
  const document = JSON.parse(source);
  const deletion =
    document.paths["/v1/sites/{siteId}/wifi/broadcasts/{wifiBroadcastId}"]
      .delete;
  const parameters: { name: string; in: string; required?: boolean }[] =
    deletion.parameters;
  const force = parameters.find(
    ({ name, in: at }) => at === "query" && name === "force",
  );
  if (!force || force.required)
    throw new Error("Review the Wi-Fi broadcast deletion parameters.");
  deletion.parameters = parameters.filter((parameter) => parameter !== force);
  return JSON.stringify(document);
}
