import {
  SectionHeader,
  type SectionHeaderProps,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import styles from "./sections.module.css";

/** The parts of a page, evenly apart. */
export const Sections = ({ children }: { children: ReactNode }) => (
  <div className={styles.sections}>{children}</div>
);

export const Section = ({
  children,
  ...header
}: SectionHeaderProps & { children: ReactNode }) => (
  <section>
    <SectionHeader {...header} />
    {children}
  </section>
);
