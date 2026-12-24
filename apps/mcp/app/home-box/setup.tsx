import { AccessFields } from "./access-fields";
import { setUp } from "./actions";

interface Props {
  machines: { id: string; name: string; system: string }[];
}

export function Setup({ machines }: Props) {
  return (
    <>
      <h2>Set up home box</h2>
      <p>
        1. On the box, run <code>agent-tools login</code>, then{" "}
        <code>agent-tools serve</code>.
      </p>
      <p>
        2. Point a Cloudflare Tunnel at it, behind Cloudflare Access, then fill
        these in. The steps are in <code>docs/setup.md</code>.
      </p>
      <form action={setUp}>
        <p>
          <label>
            Machine{" "}
            <select name="machineId" required>
              {machines.map(({ id, name, system }) => (
                <option key={id} value={id}>
                  {name} ({system})
                </option>
              ))}
            </select>
          </label>{" "}
          <small>Only this machine can get the agent-tools token.</small>
        </p>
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
    </>
  );
}
