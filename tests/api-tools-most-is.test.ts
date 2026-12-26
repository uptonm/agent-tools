import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import type { ApiConnector } from "@agent-tools/internal/api";
import { config } from "./api-tools/fixture";

/** A path part that may never sit in a group that can be on Allow. */
const NEVER_ALLOW = new Set(["rulesets", "rules", "protection"]);

const complains = (api: ApiConnector) =>
  api.calls.some((call) => {
    if (
      !call.path.split("/").some((part) => NEVER_ALLOW.has(part.toLowerCase()))
    )
      return false;
    const group = api.config.groups.find(({ name }) => name === call.group);
    return group?.mostIs !== "ask";
  });

const made = (mostIs?: "ask"): ApiConnector => ({
  calls: [
    {
      name: "test_api_get_ruleset",
      method: "GET",
      path: "/zones/{zone_id}/rulesets/{ruleset_id}",
      title: "Get a ruleset",
      description: "Get a ruleset",
      effect: "read",
      careful: false,
      group: "test/things",
      since: 1,
      inputs: [],
      leavesOut: [],
      needs: [],
      showsNow: false,
      old: false,
    },
  ],
  leftOut: [],
  config: {
    ...config,
    groups: [
      {
        name: "test/things",
        label: "Things",
        careful: "Changes test data",
        ...(mostIs && { mostIs }),
      },
    ],
  },
  update: 1,
  async send() {
    throw new Error("The check sends nothing.");
  },
});

test("a call that may never be on Allow is in a group with mostIs ask", async () => {
  for (const connector of connectors) {
    const loaded = connector.api && (await connector.api());
    if (!loaded) continue;
    expect(complains(loaded.api)).toBe(false);
  }
  expect(complains(made("ask"))).toBe(false);
  expect(complains(made())).toBe(true);
});
