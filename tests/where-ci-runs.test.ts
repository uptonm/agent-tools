import { expect, test } from "bun:test";
import { join } from "node:path";

const workflow = await Bun.file(
  join(import.meta.dir, "../.github/workflows/ci.yml"),
).text();
const places = [...workflow.matchAll(/^ +runs-on: (.*)$/gm)].map(
  (found) => found[1] ?? "",
);

/** What GitHub makes of the line. An expression like ours means the same in JavaScript. */
function machineFor(place: string, variable?: string) {
  const expression = place.match(/^\$\{\{ (.*) \}\}$/)?.[1];
  if (!expression) return place;
  // A variable that isn't there is an empty text.
  return new Function("vars", `return ${expression}`)({
    LINUX_RUNNER: variable ?? "",
  });
}

test("every job runs on GitHub's machines, unless the variable names the one at home", () => {
  expect(places.length).toBe(workflow.match(/^ {4}steps:$/gm)?.length ?? 0);
  for (const place of places) {
    for (const variable of [
      undefined,
      "",
      " ",
      "nonsense",
      "home-linux",
      "true",
      "macos-26",
    ]) {
      expect(machineFor(place, variable)).toBe("ubuntu-24.04");
    }
    expect(machineFor(place, "home-linux-x64")).toBe("home-linux-x64");
  }
});
