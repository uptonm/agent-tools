import type { SavedSetup } from "../../../db/home-box-setups";
import { isSetupOffered } from "../../../home-box/setup/run";
import { AccessFields } from "./access-fields";
import { setUp } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";
import { SetupWithCloudflare } from "./setup-with-cloudflare";

interface Props {
  machines: MachineChoice[];
  last: SavedSetup | undefined;
}

export function Setup({ machines, last }: Props) {
  const isOffered = isSetupOffered();
  return (
    <>
      <h2>Set up Home Connection</h2>
      <p>
        1. On the machine at home, install <code>cloudflared</code>, run{" "}
        <code>agent-tools login</code>, then <code>agent-tools serve</code>. The
        steps are in <code>docs/setup.md</code>.
      </p>
      {isOffered ? (
        <>
          <p>2. Pick the machine and an address for it.</p>
          <SetupWithCloudflare machines={machines} last={last} />
          <details>
            <summary>Or make the tunnel by hand</summary>
            <p>{BY_HAND}</p>
            <ByHand machines={machines} />
          </details>
        </>
      ) : (
        <>
          <p>2. {BY_HAND}</p>
          <ByHand machines={machines} />
        </>
      )}
    </>
  );
}

const BY_HAND = (
  <>
    Point a Cloudflare Tunnel at it, behind Cloudflare Access, then fill these
    in. The steps are in <code>docs/setup.md</code>.
  </>
);

function ByHand({ machines }: Pick<Props, "machines">) {
  return (
    <form action={setUp}>
      <MachineField machines={machines} />
      <p>
        <label>
          Tunnel address{" "}
          <input
            name="address"
            placeholder="https://[tunnel address]"
            autoComplete="off"
            required
          />
        </label>
      </p>
      <AccessFields />
      <p>The agent-tools token is made for you.</p>
      <button type="submit">Check and save</button>
    </form>
  );
}
