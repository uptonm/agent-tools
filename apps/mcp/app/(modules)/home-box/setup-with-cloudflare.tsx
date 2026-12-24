import { nameOf } from "@agent-tools/cloudflare/home-box";
import type { SavedSetup } from "../../../db/home-box-setups";
import { forget } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";

/** The first step: which machine and which address. The next page shows what it will make. */
export function SetupWithCloudflare(props: {
  machines: MachineChoice[];
  last: SavedSetup | undefined;
}) {
  const { machines, last } = props;
  if (last?.isBusy) {
    return <p>A setup is running. Look again in a few minutes.</p>;
  }
  return (
    <>
      {last?.made && <Leftovers tag={last.made.tag} />}
      <form action="/home-box/cloudflare">
        <MachineField machines={machines} />
        <p>
          <label>
            Address{" "}
            <input
              name="hostname"
              placeholder="home-box.[your domain]"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              required
            />
          </label>{" "}
          <small>
            A new name in a domain that you have on Cloudflare. You won't open
            it yourself.
          </small>
        </p>
        <button type="submit">Show what it will make</button>
      </form>
    </>
  );
}

function Leftovers({ tag }: { tag: string }) {
  return (
    <form action={forget}>
      <p>
        The last setup's tunnel, DNS record, application and service token may
        still be on Cloudflare, named <code>{nameOf(tag)}</code>. A new setup
        deletes them first.
      </p>
      <button type="submit">Forget them</button>{" "}
      <small>Then no setup touches them, and you can delete them there.</small>
    </form>
  );
}
