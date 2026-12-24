import { nameOf } from "@agent-tools/cloudflare/home-box";
import { HOME_BOX_PORT } from "@agent-tools/internal";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { readSetup } from "../../../../db/home-box-setups";
import { makePlan } from "../../../../home-box/setup/plan";
import { isSetupOffered } from "../../../../home-box/setup/run";
import { PlainPage } from "../../../plain-page";
import { start } from "./actions";

export const metadata = { title: "Set up with Cloudflare" };

/** Everything the setup is about to do on Cloudflare, before the owner signs in there. */
export default async function PlanPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  if (!isSetupOffered()) redirect("/home-box");
  const last = await readSetup(userId);
  const made = last?.made ?? null;
  const planned = await makePlan(
    userId,
    await props.searchParams,
    made?.tag ?? null,
  );
  if (!planned) {
    return (
      <PlainPage title="Set up with Cloudflare">
        <p role="alert">
          That doesn't work. The address has to be a name in a domain of yours,
          such as home-box.example.com, and the machine one that isn't revoked.
        </p>
        <p>
          <Link href="/home-box">← Home Connection</Link>
        </p>
      </PlainPage>
    );
  }
  const { plan, machine, sealed } = planned;
  const name = <code>{nameOf(plan.tag)}</code>;
  return (
    <PlainPage title="Set up with Cloudflare">
      <p>
        <Link href="/home-box">← Home Connection</Link>
      </p>
      {made && (
        <p>
          <strong>First, this is deleted:</strong> the DNS record, tunnel,
          application and service token that the last setup made for{" "}
          {made.hostname}. They're all named <code>{nameOf(made.tag)}</code>.
        </p>
      )}
      <p>
        <strong>{made ? "Then this is made," : "This is made,"}</strong> in this
        order:
      </p>
      <ol>
        <li>
          A service token, {name}. It lasts a year, and only this app gets it.
        </li>
        <li>
          An Access application, {name}. It locks{" "}
          <strong>{plan.hostname}</strong> to that token.
        </li>
        <li>
          A tunnel, {name}. It leads to <code>agent-tools serve</code> on{" "}
          <strong>{machine.name}</strong>, port {HOME_BOX_PORT}.
        </li>
        <li>
          A DNS record that points <strong>{plan.hostname}</strong> at the
          tunnel.
        </li>
      </ol>
      <p>
        {machine.name} can only open the tunnel once we've seen the lock work.
        Nothing else on Cloudflare is changed, and it's free. If a step fails,
        what was made is deleted again.
      </p>
      <p>
        Cloudflare asks you to sign in for this. That sign-in is used once and
        then ended. It isn't the one behind Connect Cloudflare.
      </p>
      <form action={start}>
        <input type="hidden" name="plan" value={sealed} />
        <button type="submit">Sign in to Cloudflare and make these ↗</button>
      </form>
    </PlainPage>
  );
}
