import Link from "next/link";
import { requireOwner } from "../../auth/clerk";
import { findHomeBox } from "../../db/home-box";
import { listMachines } from "../../db/machines";
import { EXPLANATIONS } from "../../home-box/problems";
import { ask, findGuard } from "../../home-box/send";
import { remove } from "./actions";
import { Parts } from "./parts";
import { Setup } from "./setup";
import { Tokens } from "./tokens";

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

export default async function HomeBoxPage(props: {
  searchParams: Promise<{ problem?: string | string[] }>;
}) {
  const userId = await requireOwner();
  const notice = noticeFor((await props.searchParams).problem);
  const box = await findHomeBox(userId);
  return (
    <>
      <p>
        <Link href="/connectors">← Connectors</Link>
      </p>
      <h1>Home box</h1>
      <p>Home lab calls go through this machine.</p>
      {notice && (
        <p role="alert">
          <strong>Not saved.</strong> {notice}
        </p>
      )}
      {box ? <Saved box={box} userId={userId} /> : <New userId={userId} />}
    </>
  );
}

async function New({ userId }: { userId: string }) {
  const machines = await listMachines(userId);
  return <Setup machines={machines.filter(({ revokedAt }) => !revokedAt)} />;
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
  return (
    <>
      <form action="/home-box">
        <button type="submit">Check now</button>
      </form>
      <h2>{"reply" in sent ? "Online" : "Home box is offline"}</h2>
      {guard === "none" && (
        <p role="alert">
          <strong>Not protected.</strong> {UNGUARDED}
        </p>
      )}
      <Parts box={box} sent={sent} userId={userId} />
      <Tokens box={box} />
      <details>
        <summary>Remove</summary>
        <form action={remove}>
          <p>
            Home lab tools stop working right away. The tunnel and the service
            token stay on Cloudflare until you delete them there.
          </p>
          <button type="submit">Remove home box</button>
        </form>
      </details>
    </>
  );
}
