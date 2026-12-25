import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";

/** A path part that may never sit in a group that can be on Allow. */
const NEVER_ALLOW = new Set(["rulesets", "rules", "protection"]);

test("a call that may never be on Allow is in a group with mostIs ask", async () => {
  for (const connector of connectors) {
    const loaded = connector.api && (await connector.api());
    if (!loaded) continue;
    for (const call of loaded.api.calls) {
      if (
        !call.path
          .split("/")
          .some((part) => NEVER_ALLOW.has(part.toLowerCase()))
      )
        continue;
      const group = loaded.api.config.groups.find(
        ({ name }) => name === call.group,
      );
      expect(group?.mostIs).toBe("ask");
    }
  }
});
