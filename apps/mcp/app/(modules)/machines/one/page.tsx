import {
  AppIconTile,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  InlineAlert,
  InlineCode,
  ListRow,
  SectionHeader,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { systemName } from "../../../../server/system-name";
import { ago, agoAfter, dayOf } from "../../../../server/time";
import { AgentPlace } from "../../../agent-place";
import { ButtonWords, Name } from "../../../untrusted";
import { disconnect, revoke, signOutEverything } from "../actions";
import { KIND } from "../kind-words";
import {
  type AgentOn,
  listOnMachines,
  type OnMachine,
  type OwnSignIn,
  pairsInContainers,
  pairsUnderOneUser,
} from "../on-machines";
import styles from "../page.module.css";

export const metadata = { title: "Machine" };

const ROOT_WAYS = {
  root: "it runs as root",
  sudo: "sudo asked it for no password",
  docker: "it may use Docker",
};

const many = (count: number, one: string) =>
  count === 1 ? `1 ${one}` : `${count} ${one}s`;

/**
 * One machine: who's signed in there, and how far its agents are apart from
 * the owner. The name is in the query, because it can be anything.
 */
export default async function Machine({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[]; after?: string }>;
}) {
  const userId = await requireOwner();
  const { name, after } = await searchParams;
  // Any name has a page. One that only agents named is unknown again once the last of them is out, and the owner lands here then.
  if (typeof name !== "string" || name === "") notFound();
  const { machines } = await listOnMachines(userId);
  const machine = machines.find((each) => each.name === name);
  const parents = [{ label: "Machines", href: "/machines", icon: "laptop" }];
  return (
    <>
      <PageHeader title="Machine" parents={parents} />
      <Page>
        {machine ? (
          <On machine={machine} isAfterEverything={after === "everything"} />
        ) : (
          <EmptyState
            page
            icon="check"
            title="Nobody is signed in there"
            actions={<Button href="/machines">See all machines</Button>}
          >
            No sign-in that names the machine <Name text={name} /> works any
            more. To sign in there again, run{" "}
            <InlineCode>agent-tools login</InlineCode> on it.
          </EmptyState>
        )}
      </Page>
    </>
  );
}

function On({
  machine,
  isAfterEverything,
}: {
  machine: OnMachine;
  isAfterEverything: boolean;
}) {
  const { name, system, yours, homeConnection, agents } = machine;
  const count = yours.length + homeConnection.length + agents.length;
  return (
    <div className={styles.sections}>
      <header className={styles.title}>
        <AppIconTile name="Machine" icon="laptop" size={48} />
        <h1 className="ls-h1">
          <Name text={name} />
        </h1>
        <p className="ls-muted">{systemName(system)}</p>
      </header>
      {isAfterEverything && (
        <InlineAlert tone="warning" title="Not everything here is signed out">
          What this page showed you is signed out. What's below signed in after
          you opened it, and is still in.
        </InlineAlert>
      )}
      <Kind machine={machine} />
      <section>
        <SectionHeader title="Who's on it" count={count} />
        <Card flush>
          {yours.map((signIn) => (
            <Own key={signIn.id} signIn={signIn} />
          ))}
          {agents.map((agent) => (
            <Agent key={agent.id} agent={agent} />
          ))}
          {homeConnection.map((signIn) => (
            <Own key={signIn.id} signIn={signIn} />
          ))}
        </Card>
        <p className={`ls-help ${styles.note}`}>
          Each button ends that one sign-in, from its next call.{" "}
          {yours.length > 0 &&
            agents.length > 0 &&
            `If you revoke your own, the ${many(agents.length, "agent")} here ${agents.length === 1 ? "stays" : "stay"} in, with what you picked. `}
          An agent says itself which machine it's on. So one that names this
          machine is listed here, wherever it runs.
        </p>
      </section>
      <TitledCard title="Add an agent">
        <p className={styles.text}>
          Run <InlineCode>{"agent-tools agent add <name>"}</InlineCode> where
          the agent runs, with a name for it. It prints a link, and you pick
          there what it may do.
        </p>
      </TitledCard>
      {count > 1 && <Everything machine={machine} />}
    </div>
  );
}

/** The word for how far apart its agents are, what their CLIs found, and when. */
function Kind({ machine }: { machine: OnMachine }) {
  const { name, agents, kind, speaksAgainstSeparate } = machine;
  const { label, tone } = KIND[kind];
  const oldest = agents.reduce<Date | undefined>(
    (first, { checkedAt }) => (first && first < checkedAt ? first : checkedAt),
    undefined,
  );
  const reasons: ReactNode[] = [
    ...agents
      .filter(({ rootBy }) => rootBy)
      .map((agent) => (
        <li key={`root ${agent.id}`}>
          The CLI of <Name text={agent.name} /> found a way to become root,{" "}
          {agoAfter(agent.checkedAt)}: {agent.rootBy && ROOT_WAYS[agent.rootBy]}
          . Root reads every sign-in on a machine.
        </li>
      )),
    ...agents.flatMap((agent) =>
      agent.reads.map((read) => (
        <li key={`reads ${agent.id} ${read.id}`}>
          The CLI of <Name text={agent.name} /> could read a sign-in of yours,{" "}
          {agoAfter(agent.checkedAt)}: the one from {dayOf(read.createdAt)}
          {read.name !== name && (
            <>
              {" "}
              on <Name text={read.name} />
            </>
          )}
          . While that one works, this agent could act as you. To change that,
          revoke it.
        </li>
      )),
    ),
    ...pairsUnderOneUser(agents).map(([one, other]) => (
      <li key={`user ${one.id} ${other.id}`}>
        <Name text={one.name} /> and <Name text={other.name} /> both say they
        run as the user <Name text={one.runsAs} />. Under one user, each can
        read the other's sign-in.
      </li>
    )),
  ].filter(Boolean);
  return (
    <Card>
      <div className={styles.kind}>
        <Badge tone={tone}>{label}</Badge>
        <span className="ls-time">
          {oldest ? `Checked ${agoAfter(oldest)}` : "Never checked"}
        </span>
      </div>
      <div className={styles.text}>
        {agents.length === 0 && (
          <p>
            Everything on <Name text={name} /> counts as you. An agent there can
            do all that you can, and Activity can't tell the two of you apart.
            Nobody has looked at this machine: that happens when an agent asks
            for a sign-in of its own there.
          </p>
        )}
        {speaksAgainstSeparate && (
          <>
            <p>
              The agents here aren't kept apart. So what you picked for them
              only stops mistakes.
            </p>
            <ul>{reasons}</ul>
          </>
        )}
        {agents.length > 0 && !speaksAgainstSeparate && (
          <>
            <p>
              Each agent here says it has a user or a container of its own. When
              its CLI looked, it found no way to become root and no sign-in of
              yours that it could read. So nothing that was found speaks against
              Separate.
            </p>
            <p>
              It still counts as Open. An agent's word isn't enough for more:
              only you can call a machine Separate, and you can't yet.
            </p>
          </>
        )}
        {pairsInContainers(agents).map(([one, other]) => (
          <p key={`${one.id} ${other.id}`}>
            <Name text={one.name} /> and <Name text={other.name} /> both say
            they run in a container, as the user <Name text={one.runsAs} />.
            Nobody can tell from here whether that's one container. If it is,
            each can read the other's sign-in.
          </p>
        ))}
        {oldest && (
          <p className="ls-help">
            Each agent's own CLI looked when it asked to get in, and nobody else
            checked. The oldest of it is from {agoAfter(oldest)}. What a CLI
            didn't find then may still be there, or have come since.
          </p>
        )}
      </div>
    </Card>
  );
}

/** A sign-in of the owner's own, or Home Connection's. */
function Own({
  signIn: { id, createdAt, lastSeenAt, isHomeConnection },
}: {
  signIn: OwnSignIn;
}) {
  const since = `Signed in ${dayOf(createdAt)}`;
  return (
    <ListRow
      lead={
        <AppIconTile
          name={isHomeConnection ? "Home Connection" : "You"}
          icon={isHomeConnection ? "home" : "lock"}
          size={28}
        />
      }
      title={isHomeConnection ? "Home Connection" : "You"}
      subtitle={
        isHomeConnection
          ? `Only for Home Connection. ${since}`
          : `Everything, without asking. ${since}`
      }
      trail={
        <span className="ls-time">
          {lastSeenAt ? ago(lastSeenAt) : "Never used"}
        </span>
      }
      actions={
        <form action={revoke}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton
            size="sm"
            variant="danger"
            working="Revoking…"
            aria-label={`Revoke ${isHomeConnection ? "Home Connection's sign-in" : "your sign-in"} from ${dayOf(createdAt)}`}
          >
            Revoke
          </SubmitButton>
        </form>
      }
    />
  );
}

function Agent({
  agent: { id, name, returnsTo, inContainer, checkedAt, lastSeenAt },
}: {
  agent: AgentOn;
}) {
  return (
    <ListRow
      lead={<Avatar name="Agent" bot size={28} />}
      title={
        <TextLink href={`/agents/${id}`}>
          <Name text={name} />
        </TextLink>
      }
      subtitle={
        <>
          <AgentPlace text={returnsTo} isWhole />
          <span className={styles.looked}>
            {inContainer && "In a container. "}
            Its CLI looked {agoAfter(checkedAt)}.
          </span>
        </>
      }
      trail={
        <span className="ls-time">
          {lastSeenAt ? ago(lastSeenAt) : "Never used"}
        </span>
      }
      actions={
        <form action={disconnect}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton
            size="sm"
            variant="danger"
            working="Disconnecting…"
            aria-label={`Disconnect ${name}`}
          >
            Disconnect
          </SubmitButton>
        </form>
      }
    />
  );
}

/** The second button: all that the page shows, at once. Its list is what it ends, by their IDs. */
function Everything({
  machine: { name, yours, homeConnection, agents },
}: {
  machine: OnMachine;
}) {
  return (
    <TitledCard
      title={
        <>
          Sign out everything on <Name text={name} />
        </>
      }
    >
      <div className={styles.text}>
        <p>This ends all of these at once, each from its next call:</p>
        <ul>
          {yours.map(({ id, createdAt }) => (
            <li key={id}>
              <strong>Your sign-in from {dayOf(createdAt)}.</strong> The CLI
              there is signed out, for you and for whatever used it as you.
            </li>
          ))}
          {agents.map(({ id, name: agent }) => (
            <li key={id}>
              <strong>
                <Name text={agent} />.
              </strong>{" "}
              It's disconnected, and what it asked for is cancelled. To come
              back, it has to ask again.
            </li>
          ))}
          {homeConnection.map(({ id, createdAt }) => (
            <li key={id}>
              <strong>
                Home Connection's sign-in from {dayOf(createdAt)}.
              </strong>{" "}
              Home Connection stops, and the connectors that run at home stop
              working until you set it up again.
            </li>
          ))}
        </ul>
        <p>
          Nothing else ends, also not on a machine with the same name. Whoever
          signs in here after you opened this page stays in.
        </p>
        <form action={signOutEverything}>
          <input type="hidden" name="name" value={name} />
          {[...yours, ...homeConnection].map(({ id }) => (
            <input key={id} type="hidden" name="machine" value={id} />
          ))}
          {agents.map(({ id }) => (
            <input key={id} type="hidden" name="agent" value={id} />
          ))}
          <SubmitButton variant="danger" working="Signing out…">
            <ButtonWords text={`Sign out everything on ${name}`} />
          </SubmitButton>
        </form>
      </div>
    </TitledCard>
  );
}
