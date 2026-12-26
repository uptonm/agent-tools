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
import { db } from "../../db/client";
import { readMachineRequest } from "../../db/machine-requests";
import { findUnnamedOn } from "../../db/sign-ins";
import { LonePage } from "../../design/lone-page";
import { AccountEmail } from "../../frame/account-actions";
import { readCode } from "../../server/machine-code";
import { systemName } from "../../server/system-name";
import { Name } from "../untrusted";
import { answerRequest } from "./actions";
import { AnswerButton, ConnectButton } from "./answer-button";
import { CodeStep } from "./code-step";
import { Gets, HOME_CONNECTION_GETS } from "./counts-as";
import { agentPathOf, type Next, NextField, readNext } from "./next-step";
import { WhoseSignIn } from "./whose";

export const metadata = { title: "Connect a machine" };

type Asked = NonNullable<Awaited<ReturnType<typeof readMachineRequest>>>;

/** The form that the answer is sent with. What the owner picks above it is a field of it. */
const FORM = "answer";

function Question({
  request,
  next,
  unnamedId,
  isChanged,
}: {
  request: Asked;
  next: Next;
  /** The Unnamed on a machine of that name, which this sign-in would join. */
  unnamedId: string | undefined;
  /** Whether a press connected nothing, because that was another one by then. */
  isChanged: boolean;
}) {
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
          <form id={FORM} action={answerRequest} className="btns">
            <input type="hidden" name="id" value={id} />
            {/* What the lines below say about Unnamed. The press only counts while that's so. */}
            <input type="hidden" name="joins" value={unnamedId ?? ""} />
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
      {isChanged && (
        <InlineAlert tone="warning" title="Nothing was connected">
          What Unnamed may do on that machine changed while this page was open.
          Read again what this sign-in gets.
        </InlineAlert>
      )}
      <InlineAlert tone="warning">
        Did you just start this? If someone sent you the code, don't connect.
      </InlineAlert>
      {next ? (
        // Home Connection's own sign-in. Nobody picks what that one counts as.
        <Gets lines={HOME_CONNECTION_GETS} />
      ) : (
        <WhoseSignIn form={FORM} hasUnnamed={unnamedId !== undefined} />
      )}
    </LonePage>
  );
}

/** What a connected machine's sign-in became, and where to go from there. */
function Connected({ request, next }: { request: Asked; next: Next }) {
  const foot = (
    <TextLink tone="quiet" href="/machines">
      See all machines
    </TextLink>
  );
  if (next) {
    return (
      <LonePage
        icon="check"
        tone="success"
        title="Agent Tools CLI is connected"
        description="The next step is on the Home Connection page."
        foot={foot}
      >
        <Button
          href={`/home-connection?machine=${request.machineId}`}
          variant="primary"
          size="touch"
          block
        >
          Go on to Home Connection
        </Button>
      </LonePage>
    );
  }
  if (request.unnamedId) {
    return (
      <LonePage
        icon="check"
        tone="success"
        title="Connected, as Unnamed"
        description="It doesn't count as you. A call from there may do what Unnamed may on that machine. Go back to your terminal."
        foot={foot}
      >
        <Button
          href={`/agents/${request.unnamedId}`}
          variant="primary"
          size="touch"
          block
        >
          See what Unnamed may do
        </Button>
      </LonePage>
    );
  }
  return (
    <LonePage
      icon="check"
      tone="success"
      title="Connected, as you"
      description="A call from there counts as you. Go back to your terminal. You can close this page."
      foot={foot}
    />
  );
}

function Outcome({ request, next }: { request: Asked; next: Next }) {
  return request.status === "connected" ? (
    <Connected request={request} next={next} />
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
  const userId = await requireOwner();
  const {
    user_code: linked,
    request: id,
    for: purpose,
    after,
  } = await searchParams;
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
      <Question
        request={request}
        next={next}
        unnamedId={await findUnnamedOn(db(), userId, request.name)}
        isChanged={after === "changed"}
      />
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
