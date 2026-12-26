import { createHash } from "node:crypto";
import type { Connector, Setting } from "@agent-tools/internal";
import { loadApi } from "../../../access/api-catalog";
import { apiServiceOf } from "../../../access/machine-tools";
import {
  type ApiGroupSetting,
  NOTHING,
  type Permissions,
  validVersion,
  withinMost,
} from "../../../access/permissions";
import type { Preset } from "../../../db/presets";

export type ApiPresetLine =
  | { name: string; title: string; group: ApiGroupSetting; newer: number }
  | { name: string; title: string; setting: Setting };

export interface ApiPreset {
  readonly lines: readonly ApiPresetLine[];
  readonly snapshot: string;
}

export type ShownPreset = Preset & { readonly api: ApiPreset };

export const PRESET_CHANGED = "The preset changed. Open the page again.";

/** Whether the preset has saved API settings, even for an API not offered here. */
export const hasApiSettings = ({ groups, tools }: Permissions) =>
  [...(groups?.values() ?? [])].some(
    ({ reads, writes }) => reads !== "off" || writes !== "off",
  ) || [...tools.keys()].some((name) => apiServiceOf(name) !== undefined);

/** What a preset can give here, and the rows that show exactly that. */
export async function apiPresetOf(
  offered: readonly Connector[],
  saved: Permissions,
): Promise<ApiPreset & { permissions: Permissions }> {
  const services = new Set([
    ...[...(saved.groups ?? [])]
      .filter(([, { reads, writes }]) => reads !== "off" || writes !== "off")
      .map(([name]) => name.split("/")[0]),
    ...[...saved.tools.keys()].map(apiServiceOf),
  ]);
  const loaded = await Promise.all(
    offered.filter(({ service }) => services.has(service)).map(loadApi),
  );
  const groups = new Map<string, ApiGroupSetting>();
  const tools = new Map<string, Setting>();
  const toolVersions = new Map<string, number>();
  const lines: ApiPresetLine[] = [];
  for (const entry of loaded) {
    if (!entry) continue;
    const { api, toolbox } = entry;
    for (const { name, label, mostIs } of api.config.groups) {
      const calls = api.calls.filter((call) => call.group === name);
      const group = saved.groups?.get(name);
      const on =
        group &&
        validVersion(group.upTo) &&
        calls.length > 0 &&
        (group.reads !== "off" || group.writes !== "off");
      const custom = calls.flatMap(({ name, title, since }) => {
        const own = saved.tools.get(name);
        // Off still holds after an update. An outdated grant gives nothing on its own.
        if (!own || (own !== "off" && saved.toolVersions?.get(name) !== since))
          return [];
        const setting = withinMost(own, mostIs);
        tools.set(name, setting);
        toolVersions.set(name, since);
        return [{ name, title: `${toolbox.label} · ${title}`, setting }];
      });
      if (on) {
        const chosen = {
          reads: withinMost(group.reads, mostIs),
          writes: withinMost(group.writes, mostIs),
          // After a rollback, the preset can know more than this server shows.
          upTo: Math.min(group.upTo, api.update),
        };
        groups.set(name, chosen);
        lines.push({
          name,
          title: `${toolbox.label} · ${label}`,
          group: chosen,
          newer: calls.filter(
            (call) =>
              call.since > chosen.upTo &&
              chosen[call.effect === "read" ? "reads" : "writes"] !== "off" &&
              !tools.has(call.name),
          ).length,
        });
      }
      lines.push(...custom);
    }
  }
  const snapshot = createHash("sha256")
    .update(
      JSON.stringify([
        [...groups].sort(),
        [...tools].sort(),
        [...toolVersions].sort(),
      ]),
    )
    .digest("hex");
  return {
    lines,
    snapshot,
    permissions: { ...NOTHING, groups, tools, toolVersions },
  };
}

export const showPresets = (
  offered: readonly Connector[],
  presets: readonly Preset[],
) =>
  Promise.all(
    presets.map(async (preset): Promise<ShownPreset> => {
      const { lines, snapshot } = await apiPresetOf(
        offered,
        preset.permissions,
      );
      return { ...preset, api: { lines, snapshot } };
    }),
  );
