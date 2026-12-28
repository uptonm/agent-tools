import {
  Button,
  DescriptionList,
  EmptyState,
  InlineAlert,
  InlineCode,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { listEntries } from "../../../../../connectors/entries";
import { readAgentRequest } from "../../../../../db/machine-requests";
import { listPresets } from "../../../../../db/presets";
import { findNamed, placeOf } from "../../../../../db/sign-ins";
import { PageHeader } from "../../../../../design/page-header";
import { systemName } from "../../../../../server/system-name";
import { dayOf } from "../../../../../server/time";
import { Name } from "../../../../untrusted";
import { livePage } from "../../../live-page";
import { PRESET_CHANGED, showPresets } from "../../api-preset";
import { LetIn } from "../../let-in";
import { itemsOf } from "../../permissions";
import { Title } from "../../title";
import styles from "./page.module.css";

export const metadata = { title: "Add an agent" };

type Asked = NonNullable<Awaited<ReturnType<typeof readAgentRequest>>>;
type There = Awaited<ReturnType<typeof findNamed>>;

/** How it could become root, as a sentence goes on. */
const ROOT_WAYS = {
  root: "it runs as root",
  sudo: "sudo asked it for no password",
  docker: "it may use Docker",
};

const PROBLEMS: Readonly<Record<string, string | undefined>> = {
  preset: PRESET_CHANGED,
  changed:
    "Nothing was allowed, because this changed while the page was open. Look again at what's below, and then decide.",
};

const minutes = (count: number) =>
  count < 1
    ? "less than a minute ago"
    : `${count} ${count === 1 ? "minute" : "minutes"} ago`;

/**
 * Where the owner lets in an agent that ran `agent-tools agent add` on a
 * machine. It opens by the request's ID, which only a code gives that they
 * typed or opened themselves. Until Allow, nothing is saved about the agent.
 */
async function AddAgent({
  params,
  searchParams,
}: {
  params: Promise<{ request: string }>;
  searchParams: Promise<{ problem?: string }>;
}) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).request);
  const request = id && (await readAgentRequest(userId, id));
  if (!request) notFound();
  const there = await findNamed(userId, {
    machineName: request.name,
    name: request.agentName,
  });
  const { problem } = await searchParams;
  const isOpen = request.status === "agent_waiting" && request.isInTime;
  return (
    <>
      <PageHeader
        title="Add an agent"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      {isOpen ? (
        <Question
          request={request}
          there={there}
          problem={
            Object.hasOwn(PROBLEMS, problem ?? "")
              ? PROBLEMS[problem ?? ""]
              : undefined
          }
          userId={userId}
        />
      ) : (
        <Outcome request={request} there={there} />
      )}
    </>
  );
}

async function Question({
  request,
  there,
  problem,
  userId,
}: {
  request: Asked;
  there: There;
  problem: string | undefined;
  userId: string;
}) {
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  const { id, code, name, agentName, runsAs, inContainer, rootBy, reads } =
    request;
  const { readsUnnamed } = request;
  const looked = minutes(request.minutesAgo);
  return (
    <LetIn
      requestId={id}
      replaces={there?.agentId}
      wasIn={false}
      items={itemsOf(entries)}
      presets={
        await showPresets(
          entries.map(({ connector }) => connector),
          presets,
        )
      }
      about={
        <>
          <Title
            agent={{
              name: agentName,
              returnsTo: placeOf({ machineName: name, runsAs }),
            }}
            status={<span className="ls-time">Asked {looked}</span>}
          />
          <div className={styles.about}>
            {problem && <InlineAlert tone="danger">{problem}</InlineAlert>}
            <InlineAlert tone="warning">
              Did you just start this? If someone sent you the code, don't allow
              it. All of this is what its own CLI says: it chose its name, and
              it says itself where it runs.
            </InlineAlert>
            <DescriptionList
              items={[
                { label: "It calls itself", value: <Name text={agentName} /> },
                { label: "Machine", value: <Name text={name} /> },
                {
                  label: "Runs as",
                  value: (
                    <>
                      <Name text={runsAs} />
                      {inContainer && ", in a container"}
                    </>
                  ),
                },
                {
                  label: "System",
                  value: <Name text={systemName(request.system)} />,
                },
                { label: "Code", value: code },
                {
                  label: "Root",
                  value: rootBy
                    ? `Its CLI found a way, ${looked}: ${ROOT_WAYS[rootBy]}`
                    : `Its CLI found no way, ${looked}`,
                },
              ]}
            />
            {there && (
              <InlineAlert
                tone="warning"
                title={`There is one with this name on this machine already`}
              >
                {there.isIn ? "It's in" : "It's out"}, with a sign-in from{" "}
                {dayOf(there.since)}. If you allow this one, that one is
                disconnected: its sign-in stops working, and what it still asked
                for ends. This one is a new agent, with what you pick here.
              </InlineAlert>
            )}
            {rootBy && (
              <InlineAlert tone="warning" title="It can become root there">
                Root reads every sign-in on that machine. So it can use each of
                them, and what you pick here only stops mistakes. If one of them
                counts as you, so does this agent.
              </InlineAlert>
            )}
            {readsUnnamed && (
              <InlineAlert
                tone="warning"
                title="It can read the sign-in that counts as Unnamed there"
              >
                So it can also do what Unnamed may on that machine, whatever you
                pick here. It can't act as you with it.
              </InlineAlert>
            )}
            {reads.length > 0 && (
              <InlineAlert
                tone="warning"
                title={
                  reads.length === 1
                    ? "It can read a sign-in of yours there"
                    : `It can read ${reads.length} sign-ins of yours there`
                }
              >
                {reads.map(({ id, name: machine }) => (
                  <span key={id}>
                    The one called <Name text={machine} />.{" "}
                  </span>
                ))}
                {reads.length === 1
                  ? "While that one works, this agent could act as you, with no limits. Once this agent is in, sign that one out in Machines."
                  : "While one of them works, this agent could act as you, with no limits. Once this agent is in, sign them out in Machines."}
              </InlineAlert>
            )}
          </div>
        </>
      }
    />
  );
}

function Outcome({ request, there }: { request: Asked; there: There }) {
  if (request.status === "agent_allowed") {
    return (
      <EmptyState
        page
        icon="check"
        title="It's in"
        actions={
          there && (
            <Button href={`/agents/${there.agentId}`} variant="primary">
              See what it may do
            </Button>
          )
        }
      >
        Go back to your terminal. <InlineCode>agent-tools who</InlineCode> says
        there who a call is from now.
      </EmptyState>
    );
  }
  return (
    <EmptyState
      page
      icon="ban"
      title="Nothing was allowed"
      actions={<Button href="/agents">See all agents</Button>}
    >
      The code no longer works. To ask again, run the command again where the
      agent runs.
    </EmptyState>
  );
}

export default livePage("agents", AddAgent);
