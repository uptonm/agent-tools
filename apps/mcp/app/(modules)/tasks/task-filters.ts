import type { TaskListIssue } from "@agent-tools/linear/tasks";
import { type Filter, filters, shows } from "./task-tree";

export const MAX_TASK_SEARCH = 120;
export const fields = {
  status: "Status",
  title: "Title",
  tag: "Tags",
  find: "Search",
};
export type Field = keyof typeof fields;
export interface Condition {
  field: Field;
  exclude: boolean;
  value: string;
}

const params = {
  title: ["title", "notTitle"],
  tag: ["tag", "notTag"],
} as const;
const cursors = ["openAfter", "closedAfter", "searchAfter"];
const keys = ["show", "find", "notStatus", ...Object.values(params).flat()];
const status = (value: string | null): value is Filter =>
  value !== null && Object.hasOwn(filters, value);

/** Keep the original list and free text URLs usable, including issue number searches. */
export function conditionsOf(query: URLSearchParams): Condition[] {
  const result: Condition[] = [];
  const excluded = query.get("notStatus");
  const shown = query.get("show");
  if (status(excluded) && excluded !== "all")
    result.push({ field: "status", exclude: true, value: excluded });
  else if (shown !== "all")
    result.push({
      field: "status",
      exclude: false,
      value: status(shown) ? shown : "open",
    });
  const find = query.get("find")?.trim().slice(0, MAX_TASK_SEARCH);
  if (find) result.push({ field: "find", exclude: false, value: find });
  for (const field of ["title", "tag"] as const) {
    for (const exclude of [false, true]) {
      for (const value of new Set(
        query
          .getAll(params[field][exclude ? 1 : 0])
          .map((raw) => raw.trim().slice(0, MAX_TASK_SEARCH)),
      )) {
        if (value) result.push({ field, exclude, value });
      }
    }
  }
  return result;
}

/** A deliberate empty search means All. A bare visit can use the saved view. */
export function filterQuery(conditions: readonly Condition[], previous = "") {
  const query = new URLSearchParams(previous);
  for (const key of [...keys, ...cursors]) query.delete(key);
  query.set("show", "all");
  for (const { field, exclude, value } of conditions) {
    if (field === "status") query.set(exclude ? "notStatus" : "show", value);
    else if (field === "find") query.set("find", value);
    else query.append(params[field][exclude ? 1 : 0], value);
  }
  return query.toString();
}

export function extraQuery(
  params: Record<string, string | string[] | undefined>,
) {
  const query = new URLSearchParams();
  for (const [key, raw] of Object.entries(params)) {
    if (!raw || ["show", "view", "find", ...cursors].includes(key)) continue;
    for (const value of Array.isArray(raw) ? raw : [raw])
      query.append(key, value);
  }
  if (params.show === "open") query.set("show", "open");
  return query.toString();
}

/** Plain search uses Linear and project matching. Test the remaining conditions
 * on each issue, before retaining the parents that give matches context. */
export function matchesConditions(
  issue: TaskListIssue,
  conditions: readonly Condition[],
) {
  return conditions.every(({ field, exclude, value }) => {
    if (field === "find") return true;
    if (field === "status")
      return status(value) && shows(issue, value) !== exclude;
    const text = value.toLowerCase();
    const matches =
      field === "title"
        ? issue.title.toLowerCase().includes(text)
        : issue.labels.some((label) => label.name.toLowerCase().includes(text));
    return matches !== exclude;
  });
}

export const preferenceKey = "agent-tools.tasks.filters.v1";
export function defaultAddress(
  location: Pick<Location, "search" | "hash">,
  saved: string | null,
) {
  if (location.search || location.hash || !saved) return;
  return `/tasks?${filterQuery(conditionsOf(new URLSearchParams(saved)))}`;
}
