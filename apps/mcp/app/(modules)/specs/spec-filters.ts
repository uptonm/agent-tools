import type { Criterion } from "../guided-search";

export const reviewStates = {
  accepted: "Accepted",
  waiting: "Needs review",
  proposal: "Agent proposal",
  changed: "Changed in GitHub",
  new: "New in GitHub",
  deleted: "Deleted in GitHub",
};
export const sourceStates = { checked: "Checked", overdue: "Overdue" };
const keys = {
  find: "q",
  title: "title",
  repo: "repo",
  area: "area",
  status: "status",
  source: "freshness",
} as const;
export type SpecField = keyof typeof keys;
export type SpecFilter = Criterion<SpecField>;
export const savedSpecs = "agent-tools.specs.filters.v1";
const param = (field: SpecField, exclude: boolean) =>
  exclude
    ? `not${field.charAt(0).toUpperCase()}${field.slice(1)}`
    : keys[field];
export function specFilters(query: URLSearchParams) {
  const result: SpecFilter[] = [];
  for (const field of Object.keys(keys) as SpecField[]) {
    for (const exclude of [false, true]) {
      if (field === "find" && (exclude || query.getAll("q").length !== 1))
        continue;
      for (const raw of new Set(query.getAll(param(field, exclude)))) {
        const value = raw.trim();
        if (
          !value ||
          (field === "repo" && !/^\d+$/.test(value)) ||
          (field === "status" && !Object.hasOwn(reviewStates, value)) ||
          (field === "source" && !Object.hasOwn(sourceStates, value))
        )
          continue;
        result.push({ field, value, exclude });
      }
    }
  }
  return result;
}
export function specQuery(chips: readonly SpecFilter[], previous = "") {
  const params = new URLSearchParams(previous);
  for (const field of Object.keys(keys) as SpecField[])
    for (const exclude of [true, false]) params.delete(param(field, exclude));
  if (params.get("view") === "all") params.delete("view");
  for (const { field, value, exclude } of chips)
    params.append(param(field, exclude), value);
  const status = chips.find((chip) => chip.field === "status");
  if (
    status &&
    !status.exclude &&
    params.get("status") !== new URLSearchParams(previous).get("status")
  )
    params.set("view", status.value === "accepted" ? "accepted" : "changes");
  if (!chips.length && !params.has("view")) params.set("view", "all");
  return params.toString();
}
