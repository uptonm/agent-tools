import {
  AppIconTile,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  InlineAlert,
  InlineCode,
  ListRow,
  SectionHeader,
  TextField,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { requireOwner } from "../../../../auth/clerk";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { LONGEST_MACHINE_NAME } from "../../../../machines/cordon";
import { availability } from "../../../../machines/worker-machines";
import { systemName } from "../../../../server/system-name";
import { ago, agoAfter, dayOf } from "../../../../server/time";
import { AgentPlace } from "../../../agent-place";
import { ButtonWords, Name } from "../../../untrusted";
import {
  callSeparate,
  disconnect,
  drainWorkerMachine,
  registerWorkerMachine,
  revoke,
  savePowerHelper,
  setCordon,
  signOutEverything,
  signOutUnnamed,
  takeBackSeparateFor,
} from "../actions";
import { DrainReport } from "../drain-report";
import { badgeOf } from "../kind-words";
import {
  type AgentOn,
  guardPageOf,
  LONGEST_NAME,
  listOnMachines,
  type OnMachine,
  type OwnSignIn,
  pairsInContainers,
  pairsUnderOneUser,
  type UnnamedSignIn,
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

/** What the page says once, right after one of its buttons. */
const AFTER = {
  everything: {
    tone: "warning",
    title: "Not everything here is signed out",
    text: "What this page showed you is signed out. What's below signed in after you opened it, and is still in.",
  },
  guarded: {
    tone: "success",
    title: "Nothing here counts as you any more",
    text: "What was your sign-in here counts as Unnamed, from its next call. You change what Unnamed may do on its page.",
  },
  changed: {
    tone: "warning",
    title: "Nothing was changed",
    text: "This machine changed while the page was open. Look again at what's below.",
  },
} as const;

const isAfter = (after: string | undefined): after is keyof typeof AFTER =>
  after !== undefined && after in AFTER;

/**
 * One machine: who's signed in there, and how far its agents are apart from
 * the owner. The name is in the query, because it can be anything.
 */
export default async function Machine({
  searchParams,
}: {
  searchParams: Promise<{
    name?: string | string[];
    environment?: string | string[];
    after?: string;
  }>;
}) {
  const userId = await requireOwner();
  const { name, environment, after } = await searchParams;
  // Any name that a machine could have has a page. One that only agents named is unknown again once the last of them is out, and the owner lands here then.
  if (typeof name !== "string" || name === "") notFound();
  if (name.length > LONGEST_MACHINE_NAME) notFound();
  if (
    environment !== undefined &&
    (typeof environment !== "string" || environment === "")
  )
    notFound();
  const { machines } = await listOnMachines(userId);
  const machine = machines.find((each) =>
    environment === undefined
      ? each.name === name && each.environment === undefined
      : each.environment === environment,
  );
  // A longer label belongs only to a known T3 Code destination.
  if (!machine && name.length > LONGEST_NAME) notFound();
  const parents = [{ label: "Machines", href: "/machines", icon: "laptop" }];
  return (
    <>
      <PageHeader title="Machine" parents={parents} />
      <Page>
        {machine ? (
          <On machine={machine} after={isAfter(after) ? after : undefined} />
        ) : (
          // Without the name: anybody can write a link with any name in it.
          <EmptyState
            page
            icon="check"
            title="Nobody is signed in on that machine"
            actions={<Button href="/machines">See all machines</Button>}
          >
            No sign-in that names it works any more. To sign in there again, run{" "}
            <InlineCode>agent-tools login</InlineCode> on it.
          </EmptyState>
        )}
      </Page>
    </>
  );
}

function On({
  machine,
  after,
}: {
  machine: OnMachine;
  after: keyof typeof AFTER | undefined;
}) {
  const {
    name,
    environment,
    system,
    yours,
    homeConnection,
    agents,
    unnamed,
    places,
  } = machine;
  const count =
    yours.length + homeConnection.length + agents.length + unnamed.length;
  // Anybody can write a link that says "guarded". It's only said while no sign-in here counts as the owner.
  const said = after === "guarded" && yours.length > 0 ? undefined : after;
  return (
    <div className={styles.sections}>
      <header className={styles.title}>
        <AppIconTile name="Machine" icon="laptop" size={48} />
        <h1 className="ls-h1">
          <Name text={name} />
        </h1>
        <p className="ls-muted">
          {systemName(system)}
          {environment && (
            <>
              {" "}
              · <InlineCode>{environment}</InlineCode>
            </>
          )}
        </p>
      </header>
      {said && (
        <InlineAlert tone={AFTER[said].tone} title={AFTER[said].title}>
          {AFTER[said].text}
        </InlineAlert>
      )}
      {count > 0 && <Kind machine={machine} />}
      {environment && (
        <TitledCard title={places?.drain ? "Machine drain" : "New work"}>
          <div className={styles.add}>
            {places && !places.drain && (
              <p>
                {availability(places)}
                {places.capacity !== undefined &&
                  ` · ${places.busy} of ${places.capacity} worker places busy`}
              </p>
            )}
            {places && !places.primary && places.canStart && (
              <form action={registerWorkerMachine}>
                <input type="hidden" name="environment" value={environment} />
                <Field label="Worker capacity">
                  <TextField
                    name="capacity"
                    type="number"
                    defaultValue={String(places.capacity ?? 3)}
                    required
                  />
                </Field>
                <SubmitButton working="Saving">
                  {places.capacity === undefined
                    ? "Register for queue work"
                    : "Save capacity"}
                </SubmitButton>
              </form>
            )}
            <p>
              {machine.cordoned
                ? "Cordoned. New work waits or goes to another machine until you uncordon this one."
                : "Drain asks every running thread to push its work and stop. Wait for Drained before disconnecting. Uncordon when the machine is ready again."}
            </p>
            {places?.drain && <DrainReport drain={places.drain} live />}
            {places?.timedOut && !places.drain && (
              <InlineAlert tone="warning" title="Workers still hold places">
                {places.active.join(", ")}. Check their threads before
                disconnecting.
              </InlineAlert>
            )}
            {places && !places.drain && places.waiting.length > 0 && (
              <p>Waiting for an answer · {places.waiting.join(", ")}</p>
            )}
            {places && !places.drain && places.checkpointed.length > 0 && (
              <ul>
                {places.checkpointed.map(({ task, branch, commit }) => (
                  <li key={task}>
                    {task} saved its checkpoint{" "}
                    {branch && commit && (
                      <>
                        <InlineCode>{branch}</InlineCode> at{" "}
                        <InlineCode>{commit}</InlineCode>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {(!places?.draining || (places.drain && places.timedOut)) && (
              <form action={drainWorkerMachine}>
                <input type="hidden" name="name" value={name} />
                <input type="hidden" name="environment" value={environment} />
                <SubmitButton working="Requesting checkpoints">
                  {places?.drain ? "Check progress" : "Drain machine"}
                </SubmitButton>
              </form>
            )}
            <form action={setCordon}>
              <input type="hidden" name="name" value={name} />
              <input type="hidden" name="environment" value={environment} />
              <input
                type="hidden"
                name="cordoned"
                value={machine.cordoned ? "no" : "yes"}
              />
              <SubmitButton working="Saving">
                {machine.cordoned ? "Uncordon machine" : "Cordon machine"}
              </SubmitButton>
            </form>
          </div>
        </TitledCard>
      )}
      {environment && places?.powerManaged && (
        <TitledCard title="Power helper">
          <div className={styles.add}>
            <form action={savePowerHelper}>
              <input type="hidden" name="environment" value={environment} />
              <Field
                label="Pairing code"
                help="The helper prints this at installation."
              >
                <TextField name="pairing" required />
              </Field>
              <SubmitButton working="Pairing">
                {places.powerPaired
                  ? "Replace helper sign-in"
                  : "Pair power helper"}
              </SubmitButton>
            </form>
            {places.powerPaired && (
              <form action={savePowerHelper}>
                <input type="hidden" name="environment" value={environment} />
                <input type="hidden" name="pairing" value="" />
                <SubmitButton working="Signing out">
                  Sign out helper
                </SubmitButton>
              </form>
            )}
          </div>
        </TitledCard>
      )}
      {count > 0 && (
        <section>
          <SectionHeader title="Who's on it" count={count} />
          <Card flush>
            {yours.map((signIn) => (
              <Own key={signIn.id} signIn={signIn} />
            ))}
            {unnamed.map((signIn) => (
              <Unnamed key={signIn.id} signIn={signIn} />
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
      )}
      {yours.length > 0 && <Guard machine={machine} />}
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

/** Why the agents of a machine aren't apart from the owner's own sign-ins there. Only while one of those counts as the owner. */
function reasonsAgainst({ name, agents }: OnMachine): ReactNode[] {
  return [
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
    ...underOneUser(agents),
  ];
}

const underOneUser = (agents: readonly AgentOn[]) =>
  pairsUnderOneUser(agents).map(([one, other]) => (
    <li key={`user ${one.id} ${other.id}`}>
      <Name text={one.name} /> and <Name text={other.name} /> both say they run
      as the user <Name text={one.runsAs} />. Under one user, each can read the
      other's sign-in.
    </li>
  ));

/** On a machine where nothing counts as the owner: which agents can use more than their own sign-in. It stays Guarded all the same. */
function reasonsWithin({ agents }: OnMachine): ReactNode[] {
  return [
    ...agents
      .filter(({ rootBy }) => rootBy)
      .map((agent) => (
        <li key={`root ${agent.id}`}>
          The CLI of <Name text={agent.name} /> found a way to become root,{" "}
          {agoAfter(agent.checkedAt)}: {agent.rootBy && ROOT_WAYS[agent.rootBy]}
          . Root reads every sign-in on a machine. So this agent can use every
          sign-in here, and do the most that any of them may.
        </li>
      )),
    ...agents
      .filter(({ rootBy, readsUnnamed }) => readsUnnamed && !rootBy)
      .map((agent) => (
        <li key={`unnamed ${agent.id}`}>
          The CLI of <Name text={agent.name} /> could read a sign-in that counts
          as Unnamed now, {agoAfter(agent.checkedAt)}. So this agent can also do
          what Unnamed may.
        </li>
      )),
    ...underOneUser(agents),
  ];
}

/** The hidden fields that say which sign-ins and agents a button is about: the ones that the page shows. */
const Shown = ({
  machine: { name, yours, agents },
}: {
  machine: OnMachine;
}) => (
  <>
    <input type="hidden" name="name" value={name} />
    {yours.map(({ id }) => (
      <input key={id} type="hidden" name="machine" value={id} />
    ))}
    {agents.map(({ id }) => (
      <input key={id} type="hidden" name="agent" value={id} />
    ))}
  </>
);

/** The word for how far apart its agents are, what their CLIs found, and when. */
function Kind({ machine }: { machine: OnMachine }) {
  const { name, agents, unnamed, homeConnection, kind, saidSeparateAt } =
    machine;
  const { label, tone } = badgeOf(kind, agents.length);
  const oldest = agents.reduce<Date | undefined>(
    (first, { checkedAt }) => (first && first < checkedAt ? first : checkedAt),
    undefined,
  );
  const against = kind === "open" ? reasonsAgainst(machine) : [];
  const within = kind === "guarded" ? reasonsWithin(machine) : [];
  return (
    <Card>
      <div className={styles.kind}>
        <Badge tone={tone}>{label}</Badge>
        {/* With no agent there, nobody looked, and there was nothing to look for. */}
        {oldest && <span className="ls-time">Checked {agoAfter(oldest)}</span>}
      </div>
      <div className={styles.text}>
        {kind === "guarded" && (
          <>
            <p>
              No sign-in on <Name text={name} /> counts as you.{" "}
              {unnamed.length > 0
                ? "A call from there without an agent's name counts as Unnamed, and may do what you picked for it. Nothing gets past that, also not you when you type there."
                : agents.length > 0
                  ? "A call from there without an agent's name has no sign-in, so it gets nothing."
                  : homeConnection.length > 0 &&
                    "Only Home Connection is signed in there, and that can't use any tool."}
            </p>
            {within.length > 0 && (
              <>
                <p>
                  It stays Guarded, because none of this makes anything count as
                  you. But the agents here aren't kept apart from each other. So
                  what you picked for each only stops mistakes.
                </p>
                <ul>{within}</ul>
              </>
            )}
          </>
        )}
        {kind === "open" && agents.length === 0 && (
          <p>
            Everything on <Name text={name} /> counts as you. An agent there can
            do all that you can, and Activity can't tell the two of you apart.
          </p>
        )}
        {against.length > 0 && (
          <>
            <p>
              The agents here aren't kept apart. So what you picked for them
              only stops mistakes.
            </p>
            <ul>{against}</ul>
          </>
        )}
        {kind === "open" && agents.length > 0 && against.length === 0 && (
          <>
            <p>
              Each agent here says it has a user or a container of its own. When
              its CLI looked, it found no way to become root and no sign-in of
              yours that it could read. So nothing that was found speaks against
              Separate.
            </p>
            <p>
              It still counts as Open. An agent's word isn't enough for more:
              only you can call a machine Separate. Do that if you set it up so
              yourself. Your word is about the agents that are here now. When
              another one gets in, the machine is Open again by itself, and you
              look again.
            </p>
            <form action={callSeparate}>
              <Shown machine={machine} />
              <SubmitButton size="sm" working="Saving…">
                Call it Separate
              </SubmitButton>
            </form>
          </>
        )}
        {kind === "separate" && saidSeparateAt && (
          <>
            <p>
              You called this machine Separate {agoAfter(saidSeparateAt)}. Each
              agent here says it has a user or a container of its own, and its
              CLI found no way to become root and no sign-in of yours that it
              could read.
            </p>
            <p>
              That's your word and theirs, and nobody else checked. When another
              agent gets in here, the machine is Open again by itself, until you
              call it Separate again. Your sign-in here still counts as you.
            </p>
            <form action={takeBackSeparateFor}>
              <Shown machine={machine} />
              <SubmitButton size="sm" working="Saving…">
                Call it Open again
              </SubmitButton>
            </form>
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

/** Where the owner starts to make their sign-ins on this machine count as "Unnamed". Nothing changes before the next page. */
function Guard({ machine: { name, yours, unnamed } }: { machine: OnMachine }) {
  return (
    <TitledCard title="Guard this machine">
      <div className={styles.text}>
        <p>
          Then no sign-in here counts as you.{" "}
          {yours.length === 1
            ? "Your sign-in on it counts"
            : `Your ${yours.length} sign-ins on it count`}{" "}
          as Unnamed instead: an agent like the others, with{" "}
          {unnamed.length > 0
            ? "what Unnamed may do here now"
            : "what you pick"}
          . So an agent that reads your sign-in there gets no more than that.
        </p>
        <p>
          The next page says what changes for you and for your scripts there.
          Nothing changes before you press the button on it.
        </p>
        <Button href={guardPageOf(name)}>See what changes</Button>
      </div>
    </TitledCard>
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

/** A sign-in that was the owner's own, and counts as the machine's Unnamed. Its button ends this one alone. */
function Unnamed({
  signIn: { id, agentId, signedInAt, since, lastSeenAt },
}: {
  signIn: UnnamedSignIn;
}) {
  // Connected as Unnamed in one step, so both are the same moment.
  const wasYours = since.getTime() - signedInAt.getTime() > 1000;
  return (
    <ListRow
      lead={<Avatar name="Agent" bot size={28} />}
      title={<TextLink href={`/agents/${agentId}`}>Unnamed</TextLink>}
      subtitle={
        wasYours
          ? `Was your sign-in from ${dayOf(signedInAt)}. Counts as Unnamed since ${dayOf(since)}`
          : `Whatever calls without a name. Signed in as Unnamed ${dayOf(since)}`
      }
      trail={
        <span className="ls-time">
          {lastSeenAt ? ago(lastSeenAt) : "Never used"}
        </span>
      }
      actions={
        <form action={signOutUnnamed}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton
            size="sm"
            variant="danger"
            working="Signing out…"
            aria-label={`Sign out the sign-in from ${dayOf(signedInAt)} that counts as Unnamed`}
          >
            Sign out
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
  machine: { name, yours, homeConnection, agents, unnamed },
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
          {unnamed.map(({ id, signedInAt }) => (
            <li key={id}>
              <strong>
                The sign-in from {dayOf(signedInAt)} that counts as Unnamed.
              </strong>{" "}
              The CLI there is signed out, for whatever calls without a name.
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
          {unnamed.map(({ id }) => (
            <input key={id} type="hidden" name="unnamed" value={id} />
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
