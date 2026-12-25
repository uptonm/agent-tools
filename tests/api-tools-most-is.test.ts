import { expect, test } from "bun:test";
import { connectors } from "@agent-tools/catalog";

/** Route patterns that may never sit in a group that can be on Allow. */
const NEVER_ALLOW = [
  /^\/repos\/\{[^}]+\}\/\{[^}]+\}\/rulesets(?:\/|$)/,
  /^\/repos\/\{[^}]+\}\/\{[^}]+\}\/branches\/\{[^}]+\}\/protection(?:\/|$)/,
];

test("a call that may never be on Allow is in a group with mostIs ask", async () => {
  for (const connector of connectors) {
    const loaded = connector.api && (await connector.api());
    if (!loaded) continue;
    for (const call of loaded.api.calls) {
      if (!NEVER_ALLOW.some((pattern) => pattern.test(call.path))) continue;
      const group = loaded.api.config.groups.find(
        ({ name }) => name === call.group,
      );
      expect(group?.mostIs).toBe("ask");
    }
  }
});
