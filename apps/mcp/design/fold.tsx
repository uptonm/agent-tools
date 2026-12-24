import { Icon } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./fold.module.css";

/** A title that opens what's below it. Looks like the kit's Accordion, which opens nothing without a script. */
export const Fold = ({
  title,
  isOpen,
  children,
}: {
  title: string;
  /** Whether it's open from the start. */
  isOpen?: boolean;
  children: ReactNode;
}) => (
  <details className={`ls-acc ${styles.fold}`} open={isOpen}>
    <summary className="ls-acc-head">
      {title}
      <span className="caret">
        <Icon name="chevron-down" size={14} />
      </span>
    </summary>
    <div className="ls-acc-body">{children}</div>
  </details>
);
