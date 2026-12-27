import type { ReactNode } from "react";
import { Name } from "../../untrusted";
import { IdentityMark } from "./identity";
import type { Agent } from "./permissions";
import { ReturnsTo } from "./returns-to";
import styles from "./title.module.css";

/** Who an agent's page is about. The kit's header for a service, with a name and an address that aren't ours. */
export const Title = ({
  agent: { name, returnsTo },
  status,
  children,
}: {
  agent: Pick<Agent, "name" | "returnsTo">;
  status: ReactNode;
  /** What can be done with it. */
  children?: ReactNode;
}) => (
  <header className={styles.title}>
    <IdentityMark origin={returnsTo} large />
    <div className={styles.about}>
      <div className={styles.heading}>
        <h1 className="ls-h1">
          <Name text={name} />
        </h1>
        {status}
      </div>
      <ReturnsTo address={returnsTo} isWhole />
    </div>
    {children && <div className={styles.action}>{children}</div>}
  </header>
);
