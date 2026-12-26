"use client";

import { Button, SegmentedControl } from "@agent-tools/design-kit";
import type { PartId, Setting } from "@agent-tools/internal";
import { useState } from "react";
import {
  type Change,
  change,
  NOTHING,
  type Permissions,
} from "../../../access/permissions";
import { differencesIn, isOff } from "./differences";
import {
  type Controls,
  type PermissionItem,
  PermissionRow,
  PermissionRows,
} from "./permission-rows";
import {
  ASK_MOST,
  columnsWith,
  fieldOf,
  labelOf,
  SETTINGS,
} from "./permission-words";

const OPTIONS = SETTINGS.map(({ value, label }) => ({ value, label }));
const ASK_OPTIONS = ASK_MOST.map(({ value, label }) => ({ value, label }));

/** The permissions of a preset, and what the owner changed since. Nothing counts before it's sent. */
export function usePermissions(
  items: readonly PermissionItem[],
  before: Permissions = NOTHING,
) {
  const [changes, setChanges] = useState<readonly Change[]>([]);
  const now = change(before, ...changes);
  return {
    items,
    before,
    now,
    /** How many columns and tools. */
    changed: items
      .map((item) => differencesIn(item, before, now))
      .reduce((sum, { columns, tools }) => sum + columns.length + tools, 0),
    on: items.filter((item) => !isOff(item, now)).length,
    choose: (...more: readonly Change[]) => setChanges([...changes, ...more]),
    /** Back to the preset, or on to another one. */
    forgetChanges: () => setChanges([]),
  };
}

type Chosen = ReturnType<typeof usePermissions>;

/** The rows to choose them in. */
export function ChoosePermissions({
  chosen: { items, before, now, choose },
  had,
  newer = [],
  whyNew,
}: {
  chosen: Chosen;
  /** Whose settings the owner changes, such as "Standard". */
  had?: string | undefined;
  /** What's off because it came later than the preset. */
  newer?: readonly PartId[];
  whyNew?: string;
}) {
  const controls: Controls = {
    switchFor: ({ place, label, chosen, mostIs }) => (
      <SegmentedControl
        label={label}
        options={mostIs === "ask" ? ASK_OPTIONS : OPTIONS}
        value={chosen}
        onChange={(value) => choose({ ...place, setting: value as Setting })}
      />
    ),
    enableNew: (tools) => (
      <Button size="sm" variant="secondary" onClick={() => choose(...tools)}>
        {tools.every(({ setting }) => setting === "off")
          ? `Keep these ${tools.length} off`
          : `Turn on these ${tools.length}`}
      </Button>
    ),
    buttonFor: ({ tools, setting, label }) => (
      <Button
        size="sm"
        variant={setting ? "secondary" : "ghost"}
        onClick={() => choose(...tools.map((tool) => ({ tool, setting })))}
      >
        {label}
      </Button>
    ),
  };
  /** "Standard: Writes on Ask". */
  function changedIn(item: PermissionItem): string | undefined {
    const { columns, tools } = differencesIn(item, before, now);
    const were = columns.map(
      ({ label, before }) => `${label} on ${labelOf(before)}`,
    );
    const notes = [
      ...(were.length > 0 ? [`${had}: ${were.join(", ")}`] : []),
      ...(tools > 0
        ? [`${tools} ${tools === 1 ? "tool" : "tools"} changed`]
        : []),
    ];
    return notes.length > 0 ? `${notes.join(". ")}.` : undefined;
  }
  return (
    <PermissionRows items={items}>
      {(item) => (
        <PermissionRow
          key={item.id}
          item={item}
          permissions={now}
          controls={controls}
          whyNew={
            newer.includes(item.id) && isOff(item, now) ? whyNew : undefined
          }
          changed={had ? changedIn(item) : undefined}
        />
      )}
    </PermissionRows>
  );
}

/** What a form sends of them: all that the page shows, so what it doesn't show is off. */
export const PermissionInputs = ({
  chosen: { items, before, now },
}: {
  chosen: Chosen;
}) =>
  items.flatMap(({ id, tools }) => [
    ...columnsWith(tools).map(({ column }) => {
      const field = fieldOf({ part: id, column });
      const setting = now.columns.get(id)?.[column] ?? "off";
      return <input key={field} type="hidden" name={field} value={setting} />;
    }),
    ...tools
      .filter(({ name }) => before.tools.has(name) || now.tools.has(name))
      .map(({ name }) => {
        const field = fieldOf({ tool: name });
        const setting = now.tools.get(name) ?? "";
        return <input key={field} type="hidden" name={field} value={setting} />;
      }),
  ]);
