import { differenceOf } from "../../../../suggestions/change";
import type { SuggestionDetails } from "../../../../suggestions/suggestions";
import { Changes } from "../../../../texts/changes";
import { Untrusted } from "../../../untrusted";
import request from "../request.module.css";
import styles from "./suggested.module.css";

/** What goes and what comes. With several, each has a card of its own, and only the file is the same for all. */
export function Suggested({
  details: { theirName, before, suggestions },
  choice,
}: {
  details: SuggestionDetails;
  choice?: string;
}) {
  const isOnly = choice === undefined && suggestions.length === 1;
  const one = isOnly
    ? suggestions[0]
    : suggestions.find(({ id }) => id === choice);
  return (
    <>
      {theirName !== undefined && choice === undefined && (
        <div className={styles.label}>
          Its file
          <div className={`${request.text} ${styles.file}`}>
            <Untrusted text={theirName} />
          </div>
        </div>
      )}
      {one && (
        <div className={isOnly ? undefined : styles.changes}>
          <Changes difference={differenceOf(before, one.after)} />
        </div>
      )}
    </>
  );
}
