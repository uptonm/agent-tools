import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import { readCode, readMachineRequest } from "../../db/machine-requests";
import "../plain.css";
import { Untrusted } from "../untrusted";
import { answerRequest, findRequest } from "./actions";
import { ConnectButton } from "./connect-button";
import { PROBLEMS, problemIn } from "./problems";

export const metadata = { title: "Connect a machine" };

type Asked = NonNullable<Awaited<ReturnType<typeof readMachineRequest>>>;

function EnterCode({ problem }: { problem?: string }) {
  return (
    <>
      <h1>Connect a machine</h1>
      <form action={findRequest}>
        <label>
          The code that your machine shows
          <input
            name="code"
            placeholder="XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={20}
            required
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <button type="submit">Continue</button>
      </form>
    </>
  );
}

/** A code from a link is only shown: somebody else may have sent the link. */
function CompareCode({ code }: { code: string }) {
  return (
    <>
      <h1>Does this match your machine?</h1>
      <p>
        <strong>
          <code>{code}</code>
        </strong>
      </p>
      <p>Your machine shows the same code, if you started this.</p>
      <form action={findRequest} className="decision">
        <input type="hidden" name="code" value={code} />
        <button type="submit" name="matches" value="no">
          No match
        </button>
        <button type="submit" name="matches" value="yes">
          It matches
        </button>
      </form>
    </>
  );
}

function Question({ request }: { request: Asked }) {
  const { id, code, name, system, minutesAgo } = request;
  return (
    <>
      <h1>Connect this machine?</h1>
      <dl>
        <dt>It calls itself</dt>
        <dd>
          <Untrusted text={name} />
        </dd>
        <dt>System</dt>
        <dd>
          <Untrusted text={system} />
        </dd>
        <dt>Asked</dt>
        <dd>
          {minutesAgo < 1
            ? "Less than a minute ago"
            : `${minutesAgo} ${minutesAgo === 1 ? "minute" : "minutes"} ago`}
        </dd>
        <dt>Code</dt>
        <dd>
          <code>{code}</code>
        </dd>
      </dl>
      <p>
        <strong>
          Did you just start this? If someone sent you the code, don't connect.
        </strong>
      </p>
      <p>
        It can use every tool you connected, also to change things, without
        asking first. It stays signed in until you revoke it in Machines.
      </p>
      <form action={answerRequest} className="decision">
        <input type="hidden" name="id" value={id} />
        <button type="submit" name="answer" value="denied">
          Don't connect
        </button>
        <ConnectButton />
      </form>
    </>
  );
}

function Outcome({ request }: { request: Asked }) {
  if (request.status === "connected") {
    return (
      <>
        <h1>Connected</h1>
        <p>Go back to your terminal. You can close this page.</p>
        <p>
          <a href="/machines">Machines</a>
        </p>
      </>
    );
  }
  return (
    <>
      <h1>Nothing was connected</h1>
      <p>The code no longer works. You can close this page.</p>
    </>
  );
}

async function Step({
  user_code: linked,
  request: id,
  problem,
}: Record<string, string | string[] | undefined>) {
  const { data: requestId } = z.uuid().safeParse(id);
  if (requestId) {
    const request = await readMachineRequest(requestId);
    if (request && request.status !== "waiting") {
      return <Outcome request={request} />;
    }
    return request?.isInTime ? (
      <Question request={request} />
    ) : (
      <EnterCode problem={request ? PROBLEMS.expired : PROBLEMS.gone} />
    );
  }
  const code = typeof linked === "string" ? readCode(linked) : undefined;
  return code ? (
    <CompareCode code={code} />
  ) : (
    <EnterCode problem={problemIn(problem)} />
  );
}

/** Where the owner lets a machine in that ran `agent-tools login`. */
export default async function Device({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireOwner();
  return <main className="plain">{await Step(await searchParams)}</main>;
}
