import { columnOf } from "@agent-tools/internal";
import type { ApiCall } from "@agent-tools/internal/api";
import type { LoadedApi } from "../../../../access/api-catalog";
import {
  OFF,
  type Permissions,
  settingOf,
  withinMost,
} from "../../../../access/permissions";

export const settingFor = (
  permissions: Permissions,
  call: ApiCall,
  mostIs?: "ask",
) =>
  settingOf(permissions, undefined, columnOf(call), {
    name: call.name,
    fromApi: {
      group: call.group,
      since: call.since,
      ...(mostIs && { mostIs }),
    },
  });

export const customFor = (permissions: Permissions, call: ApiCall) =>
  permissions.tools.get(call.name) === "off" ||
  permissions.toolVersions?.get(call.name) === call.since;

export function groupsFor({ api }: LoadedApi, permissions: Permissions) {
  return api.config.groups.flatMap((group) => {
    const calls = api.calls.filter((call) => call.group === group.name);
    if (!calls.length) return [];
    const chosen = permissions.groups?.get(group.name);
    const pending = calls.filter(
      (call) =>
        chosen &&
        (chosen.reads !== "off" || chosen.writes !== "off") &&
        call.since > chosen.upTo &&
        !customFor(permissions, call),
    );
    const reads = calls.filter(({ effect }) => effect === "read").length;
    return [
      {
        ...group,
        calls,
        pending,
        reads,
        writes: calls.length - reads,
        chosen: {
          reads: withinMost((chosen ?? OFF).reads, group.mostIs),
          writes: withinMost((chosen ?? OFF).writes, group.mostIs),
          upTo: chosen?.upTo ?? 0,
        },
        carefulWords: [
          ...new Set(
            calls.flatMap(({ careful }) => (careful ? [careful] : [])),
          ),
        ],
        keepOff: pending.every(
          (call) => (chosen ?? OFF)[columnOf(call)] === "off",
        ),
        needs: [
          ...new Set(
            calls.flatMap(({ needs }) =>
              needs.filter((name) => api.scopes && !api.scopes.includes(name)),
            ),
          ),
        ],
      },
    ];
  });
}

export const pathFor = (id: string, service: string) =>
  `/agents/${id}/api/${service}`;

export interface Wanted {
  readonly group?: string;
  readonly q?: string;
  readonly filter?: string;
  readonly page?: string;
}

export function toolsFor(
  loaded: LoadedApi,
  permissions: Permissions,
  wanted: Wanted,
) {
  const groups = groupsFor(loaded, permissions);
  const selected = groups.find(({ name }) => name === wanted.group);
  const groupTools = selected?.calls ?? loaded.api.calls;
  const query = wanted.q?.trim().toLowerCase() ?? "";
  const inTools = selected || query || wanted.filter;
  const pending = new Set(
    groups.flatMap(({ pending }) => pending.map(({ name }) => name)),
  );
  const tools = groupTools.filter((call) => {
    if (query && !`${call.name} ${call.title}`.toLowerCase().includes(query))
      return false;
    if (wanted.filter === "on")
      return (
        settingFor(
          permissions,
          call,
          loaded.api.config.groups.find(({ name }) => name === call.group)
            ?.mostIs,
        ) !== "off"
      );
    if (wanted.filter === "new")
      return pending.has(call.name) || call.since === loaded.api.update;
    if (wanted.filter === "rights")
      return loaded.byName.get(call.name)?.apiDetails?.missing.length;
    return true;
  });
  const pageSize = inTools ? (selected && !query ? 50 : 30) : 36;
  const total = inTools ? tools.length : groups.length;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(
    pages,
    Math.max(1, Number.parseInt(wanted.page ?? "1", 10) || 1),
  );
  const range = [(page - 1) * pageSize, page * pageSize] as const;
  return {
    groups: inTools ? [] : groups.slice(...range),
    tools: inTools ? tools.slice(...range) : [],
    selected,
    page,
    pages,
    total,
    showingTools: Boolean(inTools),
    pending,
  };
}
