import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";
import {
  factsOf,
  headlineOf,
} from "../apps/mcp/app/(modules)/connectors/answer";

test.each([
  [{ account: "octo", app: "agent-tools" }, "octo"],
  [{ account: null, access: "Gmail" }, "Gmail"],
  [{ systems: "5", down: "atlas" }, "5 systems"],
  [{ systems: "1" }, "1 system"],
  [{ rooms: "Kitchen, Office, Living Room", groups: "2" }, "3 rooms"],
  [{ rooms: "Kitchen" }, "Kitchen"],
  // Only what's called by its plural is a list.
  [{ account: "Upton, Inc" }, "Upton, Inc"],
  // From a machine at home that wasn't upgraded yet.
  [{ version: "2026.7.2", location: "Home" }, "2026.7.2"],
  [{ access: "signed in as me", monitors: "4" }, "signed in as me"],
  [{}, undefined],
  [null, undefined],
])("%j is %j in a list", (output, headline) => {
  expect(headlineOf(output)).toBe(headline);
});

test("a connector's page names every value that there is", () => {
  expect(
    factsOf({ activeAlerts: "1", down: null, worst: "down", timeZone: "UTC" }),
  ).toEqual([
    ["active alerts", "1"],
    ["worst", "down"],
    ["time zone", "UTC"],
  ]);
});

test.each(connectors.map(({ label, ...rest }) => ({ label, ...rest })))(
  "$label's page says what agents can do exactly when a tool does it",
  async ({ abilities, tools, api }) => {
    const calls = api ? (await api()).api.calls : [];
    const effects = [...tools, ...calls].map(({ effect }) => effect);
    expect(abilities.look.length > 0).toBe(effects.length > 0);
    expect(abilities.change.length > 0).toBe(
      effects.some((effect) => effect !== "read"),
    );
  },
);
