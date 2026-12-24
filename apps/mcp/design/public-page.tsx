import { TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { LonePage } from "./lone-page";
import styles from "./public-page.module.css";

/** A page to read, for anyone. It's the same for everyone, so it asks nobody who they are. */
export const PublicPage = ({
  title,
  children,
}: {
  title: string;
  /** Its paragraphs. */
  children: ReactNode;
}) => (
  <LonePage
    title={title}
    foot={
      <>
        Questions? <TextLink href="https://uptonm.dev">uptonm.dev</TextLink>
      </>
    }
  >
    <div className={styles.text}>{children}</div>
  </LonePage>
);
