import Link from "next/link";
import { requireOwner } from "../../auth/clerk";
import { findHomeBox } from "../../db/home-box";
import { listMachines } from "../../db/machines";
import { EXPLANATIONS } from "../../home-box/problems";
import { ask, isGuarded } from "../../home-box/send";
import { remove } from "./actions";
import { Parts } from "./parts";
import { Setup } from "./setup";
import { Tokens } from "./tokens";

const UNGUARDED =
  "Cloudflare Access isn't protecting this address: a request without the service token got through. Add the Access application first, as in docs/setup.md.";

/** What an action found, from its redirect. Unknown words show nothing. */
function noticeFor(problem: string | string[] | undefined) {
  if (problem === undefined) return undefined;
  if (problem === "unguarded") return UNGUARDED;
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
  const [sent, guarded] = await Promise.all([
    box.machine.revokedAt
      ? ({ problem: "revoked" } as const)
      : ask(box, { kind: "hello" }),
    isGuarded(box.address),
  ]);
  return (
    <>
      <form action="/home-box">
        <button type="submit">Check now</button>
      </form>
      <h2>{"reply" in sent ? "Online" : "Home box is offline"}</h2>
      {!guarded && (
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
