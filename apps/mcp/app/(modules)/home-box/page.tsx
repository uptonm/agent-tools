import { requireOwner } from "../../../auth/clerk";
import { findHomeBox } from "../../../db/home-box";
import { readSetup, type SavedSetup } from "../../../db/home-box-setups";
import { listMachines } from "../../../db/machines";
import { EXPLANATIONS } from "../../../home-box/problems";
import { ask, findGuard } from "../../../home-box/send";
import { waitingIn } from "../../../home-box/setup/lock";
import { PlainPage } from "../../plain-page";
import { readNotice } from "../connectors/notice";
import { checkBox, remove } from "./actions";
import { CheckButton } from "./check-button";
import { OpenSignIn } from "./open-sign-in";
import { Parts } from "./parts";
import { Setup } from "./setup";
import { Tokens } from "./tokens";
import { Waiting } from "./waiting";

const UNGUARDED =
  "Cloudflare Access isn't protecting this address: a request without the service token got through. Add the Access application first, as in docs/setup.md.";

const UNKNOWN_GUARD =
  "Something refused a request without the service token, but it doesn't look like Cloudflare Access, so the token wasn't sent there. Check the address. If it's right, turn off \"401 Response for Service Auth policies\" in the Access application, and any bot protection for this address.";

/** What an action found, from its redirect. Unknown words show nothing. */
function noticeFor(problem: string | string[] | undefined) {
  if (problem === undefined) return undefined;
  if (problem === "unguarded") return UNGUARDED;
  if (problem === "unknown-guard") return UNKNOWN_GUARD;
  if (problem === "input") return "Something in the form isn't right.";
  return Object.entries(EXPLANATIONS).find(([name]) => name === problem)?.[1]
    .message;
}

export const metadata = { title: "Home Connection" };

export default async function HomeBoxPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const search = await props.searchParams;
  const problem = noticeFor(search.problem);
  const notice = readNotice(userId, search.notice);
  const [box, last] = await Promise.all([
    findHomeBox(userId),
    readSetup(userId),
  ]);
  return (
    <PlainPage title="Home Connection">
      <p>
        A private tunnel from Agent Tools to one machine at home. Local
        connectors go through it.
      </p>
      {notice && <p role="status">{notice.text}</p>}
      {problem && (
        <p role="alert">
          <strong>Not saved.</strong> {problem}
        </p>
      )}
      <OpenSignIn last={last} />
      {box ? (
        <Saved box={box} userId={userId} />
      ) : (
        <New userId={userId} last={last} finding={noticeFor(search.waiting)} />
      )}
    </PlainPage>
  );
}

async function New(props: {
  userId: string;
  last: SavedSetup | undefined;
  finding: string | undefined;
}) {
  const { userId, last, finding } = props;
  const machines = await listMachines(userId);
  const waiting = waitingIn(last);
  const setup = (
    <Setup machines={machines.filter((each) => !each.revokedAt)} last={last} />
  );
  if (!waiting) return setup;
  return (
    <>
      <Waiting hostname={waiting.hostname} finding={finding} />
      <details>
        <summary>Start again</summary>
        {setup}
      </details>
    </>
  );
}

async function Saved(props: {
  box: NonNullable<Awaited<ReturnType<typeof findHomeBox>>>;
  userId: string;
}) {
  const { box, userId } = props;
  const [sent, guard] = await Promise.all([
    box.machine.revokedAt
      ? ({ problem: "revoked" } as const)
      : ask(box, { kind: "hello" }),
    findGuard(box.address),
  ]);
  const isOnline = "reply" in sent;
  // The setup was just now. Any other problem isn't solved by waiting.
  const isNew =
    box.isOurTunnel &&
    !box.lastSeenAt &&
    "problem" in sent &&
    (sent.problem === "tunnel" || sent.problem === "no-answer");
  return (
    <>
      {isNew ? (
        <>
          <h2>Waiting for {box.machine.name} to open the tunnel</h2>
          <p>
            That takes a minute or two. If it doesn't happen, check on that
            machine that agent-tools is up to date and that{" "}
            <code>cloudflared</code> is installed, then restart it:{" "}
            <code>sudo systemctl restart agent-tools-serve</code>
          </p>
          <CheckButton check={checkBox} />
        </>
      ) : (
        <form action="/home-box">
          <button type="submit">Check now</button>
        </form>
      )}
      {!isNew && <h2>{isOnline ? "Online" : "Home Connection is offline"}</h2>}
      {guard === "none" && (
        <p role="alert">
          <strong>Not protected.</strong> {UNGUARDED}
        </p>
      )}
      {!isNew && <Parts box={box} sent={sent} userId={userId} />}
      <Tokens box={box} />
      <details>
        <summary>Remove</summary>
        <form action={remove}>
          <p>
            Local tools stop working right away. What's on Cloudflare stays
            there: the tunnel, its DNS record, the application and the service
            token.{" "}
            {box.isOurTunnel
              ? "The next setup with Cloudflare deletes what this one made. You can also delete it there yourself."
              : "Delete them there yourself."}
          </p>
          <button type="submit">Remove Home Connection</button>
        </form>
      </details>
    </>
  );
}
