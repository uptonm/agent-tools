import type { ReactNode } from "react";
import { profileName } from "../../../db/agent-profiles";
import { Name } from "../../untrusted";
import { type AgentProfile, IdentityMark, ProfileName } from "./identity";
import type { Agent } from "./permissions";
import { ReturnsTo } from "./returns-to";
import styles from "./title.module.css";

/** Who an agent's page is about. The kit's header for a service, with a name and an address that aren't ours. */
export const Title = ({
  agent: { name, returnsTo },
  profile,
  status,
  children,
}: {
  agent: Pick<Agent, "name" | "returnsTo">;
  profile?: AgentProfile | undefined;
  status: ReactNode;
  /** What can be done with it. */
  children?: ReactNode;
}) => (
  <header className={styles.title}>
    <IdentityMark
      decorative
      origin={returnsTo}
      name={profileName(name, profile)}
      picture={profile?.picture}
    />
    <h1 className="ls-h1">
      {profile?.displayName ? (
        <ProfileName name={name} profile={profile} />
      ) : (
        <Name text={name} />
      )}
    </h1>
    <div className={styles.about}>
      <ReturnsTo address={returnsTo} isWhole />
      {status}
    </div>
    {children && <div className={styles.action}>{children}</div>}
  </header>
);
