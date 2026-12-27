import { Avatar, Icon } from "@agent-tools/design-kit";
import { AgentIcon } from "../../../design/worker-provider";
import { Name } from "../../untrusted";
import { ReturnsTo } from "./returns-to";
import styles from "./roster.module.css";

export interface AgentProfile {
  displayName: string | null;
  picture: string | null;
}

/** The original sign-in stays visible even after an agent renames itself. */
export function ProfileName({
  name,
  profile,
}: {
  name: string;
  profile?: AgentProfile | undefined;
}) {
  const alias = profile?.displayName;
  return alias && alias !== name ? (
    <>
      <Name text={alias} isWhole />{" "}
      <span className="ls-help">
        (signed in as <Name text={name} isWhole />)
      </span>
    </>
  ) : (
    <Name text={name} isWhole />
  );
}

export function IdentityMark({
  origin,
  picture,
  model,
  owner,
  small,
  decorative,
}: {
  picture?: string | null | undefined;
  origin?: string | undefined;
  model?: string | undefined;
  owner?: boolean;
  small?: boolean;
  decorative?: boolean;
}) {
  return (
    <span
      aria-hidden={decorative}
      className={styles.mark}
      data-small={small || undefined}
    >
      {owner ? (
        <Icon name="user" size={small ? 14 : 18} />
      ) : picture?.startsWith("data:image/webp;base64,") ? (
        <Avatar name="Agent" src={picture} size={small ? 24 : 32} square />
      ) : (
        <AgentIcon origin={origin} model={model} fallback="compass" />
      )}
    </span>
  );
}

export function Identity({
  agent,
  profile,
}: {
  profile?: AgentProfile | undefined;
  agent: { name: string; returnsTo: string };
}) {
  return (
    <div className={styles.identity}>
      <IdentityMark
        decorative
        origin={agent.returnsTo}
        picture={profile?.picture}
      />
      <div>
        <strong>
          <ProfileName name={agent.name} profile={profile} />
        </strong>
        <ReturnsTo address={agent.returnsTo} isWhole />
      </div>
    </div>
  );
}
