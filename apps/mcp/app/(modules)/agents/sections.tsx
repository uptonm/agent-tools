import {
  SectionHeader,
  type SectionHeaderProps,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Page } from "../../../design/page";
import styles from "./sections.module.css";

/** Shared surface for identity checks, presets and connection instructions. */
export function AgentWorkspace({ children }: { children: ReactNode }) {
  return (
    <Page>
      <div data-flat-workspace className={styles.workspace}>
        {children}
      </div>
    </Page>
  );
}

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
