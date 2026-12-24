import Form from "next/form";
import type { Via } from "../../../db/schema";
import styles from "./filter.module.css";

const CHOICES: { label: string; via?: Via }[] = [
  { label: "All" },
  { label: "MCP", via: "mcp" },
  { label: "CLI", via: "cli" },
];

/**
 * Only the calls that came in one way. Looks like the kit's SegmentedControl,
 * which does nothing before the script is there. Each of these is a form.
 */
export const Filter = ({ chosen }: { chosen: Via | undefined }) => (
  <div
    role="radiogroup"
    aria-label="How it came in"
    className={`ls-segment ${styles.filter}`}
  >
    {CHOICES.map(({ label, via }) => (
      <Form key={label} action="/activity">
        {via && <input type="hidden" name="via" value={via} />}
        {/* biome-ignore lint/a11y/useSemanticElements: a radio button doesn't send a form. */}
        <button
          type="submit"
          role="radio"
          aria-checked={via === chosen}
          className="ls-reset"
        >
          {label}
        </button>
      </Form>
    ))}
  </div>
);
