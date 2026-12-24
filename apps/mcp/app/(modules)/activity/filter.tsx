import Form from "next/form";
import type { Via } from "../../../db/schema/activity";
import styles from "./filter.module.css";

/** What the page's address asks for. */
export interface Chosen {
  via?: Via | undefined;
  show?: "changes" | undefined;
}

const EITHER_WAY: Choice[] = [
  { label: "All", value: undefined },
  { label: "MCP", value: "mcp" },
  { label: "CLI", value: "cli" },
];
const WHATEVER: Choice[] = [
  { label: "Everything", value: undefined },
  { label: "Changes", value: "changes" },
];

interface Choice {
  label: string;
  value: string | undefined;
}

/** Only what changed something, and only what came in one way. */
export const Filter = ({ chosen }: { chosen: Chosen }) => (
  <div className={styles.filters}>
    <Segments
      about="What it did"
      name="show"
      choices={WHATEVER}
      chosen={chosen}
    />
    <Segments
      about="How it came in"
      name="via"
      choices={EITHER_WAY}
      chosen={chosen}
    />
  </div>
);

/**
 * Looks like the kit's SegmentedControl, which does nothing before the script
 * is there. Each of these is a form, and keeps what the other one has.
 */
const Segments = ({
  about,
  name,
  choices,
  chosen,
}: {
  about: string;
  name: keyof Chosen;
  choices: Choice[];
  chosen: Chosen;
}) => (
  <div
    role="radiogroup"
    aria-label={about}
    className={`ls-segment ${styles.filter}`}
  >
    {choices.map(({ label, value }) => (
      <Form key={label} action="/activity">
        {Object.entries({ ...chosen, [name]: value }).map(
          ([key, kept]) =>
            kept && <input key={key} type="hidden" name={key} value={kept} />,
        )}
        {/* biome-ignore lint/a11y/useSemanticElements: a radio button doesn't send a form. */}
        <button
          type="submit"
          role="radio"
          aria-checked={value === chosen[name]}
          className="ls-reset"
        >
          {label}
        </button>
      </Form>
    ))}
  </div>
);
