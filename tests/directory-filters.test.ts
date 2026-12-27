import { expect, test } from "bun:test";
import {
  directoryFilters,
  directoryMatcher,
  directoryQuery,
} from "../apps/mcp/app/(modules)/directory-filters";

const facets = {
  find: { label: "Search", single: true },
  name: { label: "Name" },
  type: { label: "Sign-in type", choices: { web: "Web", machine: "Machine" } },
  status: { label: "Status", choices: { active: "Active", paused: "Paused" } },
};

test("directory chips preserve unrelated links, explicit empty and browser defaults", () => {
  const initial = "open=github&view=tools&q=drive+files&notName=demo&type=web";
  const chips = directoryFilters(facets, initial);
  expect(chips).toHaveLength(3);
  const saved = directoryQuery(facets, chips);
  expect(saved).not.toContain("open");
  expect(directoryFilters(facets, saved)).toEqual(chips);
  expect(directoryQuery(facets, [], initial)).toBe(
    "open=github&view=tools&filters=all",
  );
  expect(
    directoryFilters(
      facets,
      "status=bad&notType=toString&name=+&q=test&q=test",
    ),
  ).toEqual([{ field: "find", value: "test", exclude: false }]);
});
test("plain words, exact choices and exclusions apply together to directory rows", () => {
  const query = "q=DRIVE+Files&type=web&notStatus=paused&name=exa";
  const filter = directoryMatcher(facets, directoryFilters(facets, query));
  const fields = { name: ["Example", "Agent"], type: "web", status: "active" };
  expect(filter.matches("Files on Drive", fields)).toBe(true);
  expect(filter.matches("Files", fields)).toBe(false);
  expect(filter.matchesFields({ ...fields, type: "webhook" })).toBe(false);
  expect(filter.matchesFields({ ...fields, status: "paused" })).toBe(false);
  expect(filter.matchesFields({ ...fields, name: "other" })).toBe(false);
});
