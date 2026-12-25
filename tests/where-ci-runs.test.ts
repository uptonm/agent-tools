import { expect, test } from "bun:test";
import { join } from "node:path";

const workflow = await Bun.file(
  join(import.meta.dir, "../.github/workflows/ci.yml"),
).text();
const places = [...workflow.matchAll(/^ +runs-on: (.*)$/gm)].map(
  (found) => found[1] ?? "",
);

/** What GitHub makes of the line. It knows this one form, and compares without case, as GitHub does. */
function machineFor(place: string, variable = "") {
  const line =
    /^\$\{\{ vars\.LINUX_RUNNER == '([^']+)' && '([^']+)' \|\| '([^']+)' \}\}$/;
  const [, value, home, otherwise] = place.match(line) ?? [];
  return variable.toLowerCase() === value ? home : otherwise;
}

test("every job runs on GitHub's machines, unless the variable names the one at home", () => {
  expect(places.length).toBe(workflow.match(/^ {4}steps:$/gm)?.length ?? 0);
  for (const place of places) {
    // A fixed name, such as a Mac's, doesn't look at the variable.
    if (/^(ubuntu|macos)-[\w.-]+$/.test(place)) continue;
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
    for (const variable of ["home-linux-x64", "HOME-LINUX-X64"]) {
      expect(machineFor(place, variable)).toBe("home-linux-x64");
    }
  }
});
