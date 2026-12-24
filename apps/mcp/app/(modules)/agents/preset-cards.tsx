"use client";

import { RadioGroup } from "@agent-tools/design-kit";
import styles from "./preset-cards.module.css";

/** One preset of a few, by name and what it's for. */
export const PresetCards = ({
  label,
  presets,
  chosen,
  onChoose,
}: {
  label: string;
  presets: readonly { id: string; name: string; about: string }[];
  /** An ID. */
  chosen: string | undefined;
  onChoose: (id: string) => void;
}) => (
  <div className={styles.cards}>
    <RadioGroup
      cards
      label={label}
      options={presets.map(({ id, name, about }) => ({
        value: id,
        label: name,
        help: about,
      }))}
      value={chosen ?? ""}
      onChange={onChoose}
    />
  </div>
);
