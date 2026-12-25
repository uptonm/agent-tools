import {
  AppIconTile,
  Button,
  DescriptionList,
  Icon,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import { readMachineRequest } from "../../db/machine-requests";
import { LonePage } from "../../design/lone-page";
import { AccountEmail } from "../../frame/account-actions";
import { readCode } from "../../server/machine-code";
import { systemName } from "../../server/system-name";
import { Name } from "../untrusted";
import { answerRequest } from "./actions";
import { AnswerButton, ConnectButton } from "./answer-button";
import { CodeStep } from "./code-step";
import { agentPathOf, type Next, NextField, readNext } from "./next-step";

export const metadata = { title: "Connect a machine" };

type Asked = NonNullable<Awaited<ReturnType<typeof readMachineRequest>>>;

/** What it gets, and what it never does. */
const GETS = [
  {
    icon: "user",
    title: "This gives everything, as you",
    detail: "An agent gets in with agent-tools agent add, and what you pick",
  },
  {
    icon: "layers",
    title: "Use every tool you connected",
    detail: "Also to change things, without asking first",
  },
  {
    icon: "clock",
    title: "Stay signed in",
    detail: "Until you revoke it",
  },
  { icon: "ban", title: "Can't see the keys of your connectors" },
];

function Question({ request, next }: { request: Asked; next: Next }) {
  const { id, code, name, system, minutesAgo } = request;
  return (
    <LonePage
      className="consent"
      label="Permission request"
      mark={
        <div className="pair">
          <AppIconTile name="Machine" icon="terminal" size={44} />
          <Icon name="arrow-right" />
          <AppIconTile name="Agent Tools" src="/mark.svg" size={44} />
        </div>
      }
      title="Connect Agent Tools CLI?"
      description={
        <>
          Signed in as <AccountEmail />
        </>
      }
      foot={
        <>
          <form action={answerRequest} className="btns">
            <input type="hidden" name="id" value={id} />
            <NextField next={next} />
            <AnswerButton name="answer" value="denied" variant="raised">
              Don't connect
            </AnswerButton>
            <ConnectButton />
          </form>
          <p>Revoke it any time in Machines.</p>
        </>
      }
    >
      <DescriptionList
        items={[
          { label: "It calls itself", value: <Name text={name} /> },
          { label: "System", value: <Name text={systemName(system)} /> },
          { label: "Code", value: code },
          {
            label: "Asked",
            value:
              minutesAgo < 1
                ? "Less than a minute ago"
                : `${minutesAgo} ${minutesAgo === 1 ? "minute" : "minutes"} ago`,
          },
        ]}
      />
      <InlineAlert tone="warning">
        Did you just start this? If someone sent you the code, don't connect.
      </InlineAlert>
      <ul>
        {GETS.map(({ icon, title, detail }) => (
          <li key={title} className={icon === "ban" ? "no" : undefined}>
            <Icon name={icon} />
            <div>
              <b>{title}</b>
              {detail && <span>{detail}</span>}
            </div>
          </li>
        ))}
      </ul>
    </LonePage>
  );
}

function Outcome({ request, next }: { request: Asked; next: Next }) {
  return request.status === "connected" ? (
    <LonePage
      icon="check"
      tone="success"
      title="Agent Tools CLI is connected"
      description={
        next
          ? "The next step is on the Home Connection page."
          : "Go back to your terminal. You can close this page."
      }
      foot={
        <TextLink tone="quiet" href="/machines">
          See all machines
        </TextLink>
      }
    >
      {next && (
        <Button
          href={`/home-connection?machine=${request.machineId}`}
          variant="primary"
          size="touch"
          block
        >
          Go on to Home Connection
        </Button>
      )}
    </LonePage>
  ) : (
    <LonePage
      icon="ban"
      title="Nothing was connected"
      description="The code no longer works. You can close this page."
    >
      <Button href="/device" variant="primary" size="touch" block>
        Enter another code
      </Button>
    </LonePage>
  );
}

/** Where the owner lets a machine in that ran `agent-tools login`. */
export default async function Device({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOwner();
  const { user_code: linked, request: id, for: purpose } = await searchParams;
  const next = readNext(purpose);
  const { data: requestId } = z.uuid().safeParse(id);
  if (requestId) {
    const request = await readMachineRequest(requestId);
    // An agent's request has a page of its own. This one only ever connects a machine.
    if (request?.agentName) redirect(agentPathOf(requestId));
    if (request && request.status !== "waiting") {
      return <Outcome request={request} next={next} />;
    }
    return request?.isInTime ? (
      <Question request={request} next={next} />
    ) : (
      <CodeStep problem={request ? "expired" : "gone"} next={next} />
    );
  }
  return (
    <CodeStep
      linked={typeof linked === "string" ? readCode(linked) : undefined}
      next={next}
    />
  );
}
