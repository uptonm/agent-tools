"use client";

import { SegmentedControl } from "@agent-tools/design-kit";
import type { Level, PartId } from "@agent-tools/internal";
import { useState } from "react";
import type { Levels } from "../../../access/may-call";
import { type LevelItem, LevelRow, LevelRows } from "./level-rows";
import { LEVELS, labelOf } from "./level-words";

const NONE: Levels = new Map();
const OPTIONS = LEVELS.map(({ value, label }) => ({ value, label }));

/** The levels of a preset, and what the owner changed since. Nothing counts before it's sent. */
export function useLevels(items: readonly LevelItem[], base: Levels = NONE) {
  const [changes, setChanges] = useState(NONE);
  const before = (id: PartId): Level => base.get(id) ?? "off";
  const now = (id: PartId): Level => changes.get(id) ?? before(id);
  return {
    items,
    before,
    now,
    changed: items.filter(({ id }) => now(id) !== before(id)).length,
    on: items.filter(({ id }) => now(id) !== "off").length,
    choose: (id: PartId, level: Level) =>
      setChanges(new Map([...changes, [id, level]])),
    /** Back to the preset, or on to another one. */
    forgetChanges: () => setChanges(NONE),
  };
}

type Chosen = ReturnType<typeof useLevels>;

/** The list to choose them in. */
export const ChooseLevels = ({
  chosen: { items, before, now, choose },
  had,
  newer = [],
  whyNew,
}: {
  chosen: Chosen;
  /** "Was" and "Standard has", before the level that the owner changed. */
  had?: string | undefined;
  /** What's off because it came later than the preset. */
  newer?: readonly PartId[];
  whyNew?: string;
}) => (
  <LevelRows items={items}>
    {(item) => {
      const { id, label } = item;
      const level = now(id);
      return (
        <LevelRow
          key={id}
          item={item}
          level={level}
          whyNew={level === "off" && newer.includes(id) ? whyNew : undefined}
          changed={
            had && level !== before(id)
              ? `${had} ${labelOf(before(id))}`
              : undefined
          }
        >
          <SegmentedControl
            label={label}
            options={OPTIONS}
            value={level}
            onChange={(value) => choose(id, value as Level)}
          />
        </LevelRow>
      );
    }}
  </LevelRows>
);

/** What a form sends of them: each one that the page shows, so what it doesn't show is off. */
export const LevelInputs = ({ chosen: { items, now } }: { chosen: Chosen }) =>
  items.map(({ id }) => (
    <input key={id} type="hidden" name={id} value={now(id)} />
  ));
