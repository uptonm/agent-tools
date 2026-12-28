import {
  Button,
  EmptyState,
  InlineAlert,
  InlineCode,
  TextLink,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { requireOwner } from "../../../../../auth/clerk";
import { listEntries } from "../../../../../connectors/entries";
import { listPresets } from "../../../../../db/presets";
import { PageHeader } from "../../../../../design/page-header";
import {
  LONGEST_NAME,
  listOnMachines,
  type OnMachine,
  pageOf,
} from "../../../../../machines/on-machines";
import { ago, dayOf } from "../../../../../server/time";
import { OWNERS_ONLY, ownersOnly } from "../../../../../sign-ins/owners-only";
import { Name } from "../../../../untrusted";
import { PRESET_CHANGED, showPresets } from "../../../agents/api-preset";
import { itemsOf } from "../../../agents/permissions";
import { livePage } from "../../../live-page";
import styles from "../../page.module.css";
import { GuardForm } from "./guard-form";

export const metadata = { title: "Guard a machine" };

const PROBLEMS: Readonly<Record<string, string | undefined>> = {
  preset: PRESET_CHANGED,
  changed:
    "Nothing was changed, because this machine changed while the page was open. Look again at what's below, and then decide.",
};

/**
 * What the owner reads before they make their own sign-ins on a machine count
 * as "Unnamed": which ones, what that means for what runs there, and what they
 * can't do from there any more. Only the button below it changes anything.
 */
async function Guard({
  searchParams,
}: {
  searchParams: Promise<{ name?: string | string[]; problem?: string }>;
}) {
  const userId = await requireOwner();
  const { name, problem } = await searchParams;
  if (typeof name !== "string" || name === "") notFound();
  if (name.length > LONGEST_NAME) notFound();
  const { machines } = await listOnMachines(userId);
  const machine = machines.find((each) => each.name === name);
  const parents = [{ label: "Machines", href: "/machines", icon: "laptop" }];
  if (!machine || machine.yours.length === 0) {
    return (
      <>
        <PageHeader title="Guard a machine" parents={parents} />
        <EmptyState
          page
          icon="check"
          title="No sign-in on that machine counts as you"
          actions={
            <Button href={machine ? pageOf(name) : "/machines"}>
              {machine ? "See the machine" : "See all machines"}
            </Button>
          }
        >
          So there's nothing to change.
        </EmptyState>
      </>
    );
  }
  const joins = machine.unnamed[0]?.agentId;
  // Nothing to pick when they join the Unnamed that's there.
  const [entries, presets] = joins
    ? [[], []]
    : await Promise.all([listEntries(userId), listPresets(userId)]);
  return (
    <>
      <PageHeader title="Guard a machine" parents={parents} />
      <GuardForm
        name={name}
        machineIds={machine.yours.map(({ id }) => id)}
        joins={joins}
        back={pageOf(name)}
        items={itemsOf(entries)}
        presets={
          await showPresets(
            entries.map(({ connector }) => connector),
            presets,
          )
        }
        about={
          <About
            machine={machine}
            joins={joins}
            problem={
              Object.hasOwn(PROBLEMS, problem ?? "")
                ? PROBLEMS[problem ?? ""]
                : undefined
            }
          />
        }
      />
    </>
  );
}

function About({
  machine: { name, yours, agents },
  joins,
  problem,
}: {
  machine: OnMachine;
  joins: string | undefined;
  problem: string | undefined;
}) {
  return (
    <div className={styles.guard}>
      <h1 className="ls-h1">
        Guard <Name text={name} />
      </h1>
      {problem && <InlineAlert tone="danger">{problem}</InlineAlert>}
      <p>
        Now, a sign-in on this machine counts as you. So whatever can read it
        there can do all that you can, without asking
        {agents.length > 0 && ", also an agent that has a sign-in of its own"}.
        After this, nothing on this machine counts as you.
      </p>
      <section>
        <h2 className="ls-h2">What counts as Unnamed from then on</h2>
        <ul>
          {yours.map(({ id, createdAt, lastSeenAt }) => (
            <li key={id}>
              <strong>Your sign-in from {dayOf(createdAt)}.</strong>{" "}
              {lastSeenAt ? `Last used ${ago(lastSeenAt)}.` : "Never used."}
            </li>
          ))}
        </ul>
        <p>
          {yours.length === 1 ? "It keeps" : "Each keeps"} working, as an
          agent's: Unnamed.{" "}
          {joins ? (
            <>
              There is an Unnamed on this machine already, and{" "}
              {yours.length === 1 ? "it joins" : "they join"} that one.{" "}
              <TextLink href={`/agents/${joins}`}>
                See what Unnamed may do there
              </TextLink>
              .
            </>
          ) : (
            "You pick below what Unnamed may do."
          )}{" "}
          Only what's listed here changes. A sign-in that comes after you opened
          this page isn't touched.
        </p>
      </section>
      <section>
        <h2 className="ls-h2">What changes there</h2>
        <ul>
          <li>
            <strong>
              Your scripts there are Unnamed from their next call.
            </strong>{" "}
            Whatever runs <InlineCode>agent-tools</InlineCode> there without an
            agent's name may only do what Unnamed may. A tool that's on Ask
            waits for you in Approvals. A tool that's off is refused.
          </li>
          <li>
            <strong>So are you, when you type there.</strong> Nothing gets past
            what Unnamed may do, and nothing you type there says "this is me".
            You change what it may do here on the site.
          </li>
          <li>
            <strong>Pause all agents stops Unnamed too.</strong>
          </li>
        </ul>
      </section>
      <section>
        <h2 className="ls-h2">From this machine, you can no longer</h2>
        <ul>
          {ownersOnly().map((address) => (
            <li key={address}>{OWNERS_ONLY[address].cant}</li>
          ))}
        </ul>
        <p>
          <InlineCode>agent-tools upgrade</InlineCode> still works there, and so
          does adding an agent.
        </p>
      </section>
      <InlineAlert tone="warning" title="No button takes this back">
        A sign-in that counts as Unnamed never counts as you again. To count as
        you on this machine again, run{" "}
        <InlineCode>agent-tools login</InlineCode> there and pick "Count it as
        me". That's a new sign-in, and the machine is Open again.
      </InlineAlert>
    </div>
  );
}

export default livePage("machines", Guard);
