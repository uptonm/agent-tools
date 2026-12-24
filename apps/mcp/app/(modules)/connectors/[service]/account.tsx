import { DescriptionList, TextLink } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { Suspense } from "react";
import { listRequests } from "../../../../db/approvals";
import { TitledCard } from "../../../../design/titled-card";
import { ago, dayOf } from "../../../../time";
import { factsOf } from "../answer";
import { check } from "../check";
import styles from "./account.module.css";
import { Again } from "./state";

interface Props {
  connector: Connector;
  userId: string;
  connectedAt: Date | undefined;
  lastUsedAt: Date | undefined;
}

/** Whose account it is. What the service says about it comes once it has answered. */
export function Account(props: Props) {
  const { label, connection } = props.connector;
  return (
    <TitledCard title="Account">
      <Suspense fallback={<Known {...props} />}>
        <Answered {...props} />
      </Suspense>
      {connection?.kind === "installed" && props.connectedAt && (
        <p className={`ls-help ${styles.note}`}>
          Disconnecting only forgets it here.{" "}
          <TextLink href={connection.managePage} external>
            {`Change or remove it on ${label}`}
          </TextLink>
        </p>
      )}
    </TitledCard>
  );
}

async function Answered({ connector, userId, ...known }: Props) {
  const result = await check(connector, userId);
  // When it doesn't work, the page says so with a button of its own.
  const mayAgain =
    result.ok &&
    connector.connection?.kind === "oauth" &&
    known.connectedAt !== undefined;
  return (
    <>
      <Known {...known} answer={result.ok ? result.output : {}} />
      {mayAgain && <MorePermissions connector={connector} userId={userId} />}
    </>
  );
}

/** A sign-in only has the permissions that the tools needed back then. */
async function MorePermissions({
  connector,
  userId,
}: Pick<Props, "connector" | "userId">) {
  const { service, label } = connector;
  const waiting = await listRequests(userId, ["waiting"]);
  const isAskedFor = waiting.some((request) => request.service === service);
  return (
    <div className={styles.more}>
      <p className="ls-help">
        {`New tools may need more permissions. Connect again to give them. Everything stays as it is until you say yes on ${label}’s page.`}
        {isAskedFor &&
          " What agents asked for and you haven’t decided yet is then cancelled."}
      </p>
      <Again connector={connector} verb="Connect again" isQuiet />
    </div>
  );
}

function Known({
  answer,
  connectedAt,
  lastUsedAt,
}: {
  answer?: unknown;
  connectedAt: Date | undefined;
  lastUsedAt: Date | undefined;
}) {
  const facts = factsOf(answer).map(([name, value]) => ({
    label: `${name.charAt(0).toUpperCase()}${name.slice(1)}`,
    value,
  }));
  return (
    <DescriptionList
      items={[
        ...facts,
        ...(connectedAt
          ? [{ label: "Connected", value: dayOf(connectedAt) }]
          : []),
        {
          label: "Last used",
          value: lastUsedAt ? ago(lastUsedAt) : "Not lately",
        },
      ]}
    />
  );
}
