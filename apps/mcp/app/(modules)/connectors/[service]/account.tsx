import { DescriptionList, TextLink } from "@agent-tools/design-kit";
import type { Connector } from "@agent-tools/internal";
import { Suspense } from "react";
import { listRequests } from "../../../../db/approvals";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { ago, dayOf } from "../../../../server/time";
import { factsOf, notGrantedIn } from "../answer";
import { check } from "../check";
import { shareKey } from "../guide-actions";
import styles from "./account.module.css";
import { Again } from "./state";

interface Props {
  connector: Connector;
  userId: string;
  connectedAt: Date | undefined;
  lastUsedAt: Date | undefined;
  /** Another service at the same address, whose key may work here too. */
  sharedFrom?: string | undefined;
}

/** Whose account it is. What the service says about it comes once it has answered. */
export function Account(props: Props) {
  const { label, connection } = props.connector;
  return (
    <TitledCard title="Account">
      <Suspense fallback={<Known {...props} />}>
        <Answered {...props} />
      </Suspense>
      {props.sharedFrom && (
        <form action={shareKey} className={styles.more}>
          <input type="hidden" name="service" value={props.connector.service} />
          <p className="ls-help">
            {`${props.sharedFrom} is connected at the same address. With its key, agents may be able to do more here. What you saved stays.`}
          </p>
          <SubmitButton working="Trying it…">
            {`Use ${props.sharedFrom}’s key`}
          </SubmitButton>
        </form>
      )}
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
  // When it doesn't work, the page says so with a button of its own. Without an
  // app, as at Home Assistant, a sign-in always has all that its user may do.
  const mayAgain =
    result.ok &&
    connector.connection?.kind === "oauth" &&
    connector.connection.app !== undefined &&
    known.connectedAt !== undefined;
  return (
    <>
      <Known
        {...known}
        connector={connector}
        answer={result.ok ? result.output : {}}
      />
      {mayAgain && (
        <MorePermissions
          connector={connector}
          userId={userId}
          notGranted={notGrantedIn(result.output)}
        />
      )}
    </>
  );
}

/** A sign-in only has the permissions that the tools needed back then. */
async function MorePermissions({
  connector,
  userId,
  notGranted,
}: Pick<Props, "connector" | "userId"> & { notGranted: string | undefined }) {
  const { service, label } = connector;
  const waiting = await listRequests(userId, ["waiting"]);
  const isAskedFor = waiting.some((request) => request.service === service);
  return (
    <div className={styles.more}>
      <p className="ls-help">
        {notGranted
          ? `${notGranted}. Connect again to allow it.`
          : "New tools may need more permissions. Connect again to give them."}
        {` Everything stays as it is until you say yes on ${label}’s page.`}
        {isAskedFor &&
          " What agents asked for and you haven’t decided yet is then cancelled."}
      </p>
      <Again connector={connector} verb="Connect again" isQuiet />
    </div>
  );
}

function Known({
  connector,
  answer,
  connectedAt,
  lastUsedAt,
}: Pick<Props, "connector" | "connectedAt" | "lastUsedAt"> & {
  answer?: unknown;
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
        // Activity only has calls of tools, so it can't say for one without any.
        ...(connector.onlyFor
          ? []
          : [
              {
                label: "Last used",
                value: lastUsedAt ? ago(lastUsedAt) : "Not lately",
              },
            ]),
      ]}
    />
  );
}
