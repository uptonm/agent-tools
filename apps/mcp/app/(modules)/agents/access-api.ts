import { columnOf } from "@agent-tools/internal";
import type { LoadedApi } from "../../../access/api-catalog";
import type { Permissions } from "../../../access/permissions";
import { countAccess } from "./access-summary";

export function countApiAccess({ tools }: LoadedApi, permissions: Permissions) {
  return countAccess(
    undefined,
    tools.map((tool) => ({
      ...tool,
      title: tool.title ?? tool.name,
      column: columnOf(tool),
    })),
    permissions,
  );
}
