import { TextField } from "../../../design/field";
import { SubmitButton } from "../../../design/submit-button";
import { AccessFields } from "./access-fields";
import { setUp } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";
import styles from "./setup.module.css";

/** For a tunnel and a lock that the owner made on Cloudflare. */
export const TunnelByHand = (props: {
  machines: MachineChoice[];
  chosen: string | undefined;
}) => (
  <form action={setUp} className={styles.fields}>
    <p className={styles.text}>
      For a Cloudflare Tunnel of your own that leads to the machine, behind
      Cloudflare Access. The agent-tools token is made for you.
    </p>
    <MachineField {...props} />
    <TextField
      label="Tunnel address"
      name="address"
      placeholder="https://[tunnel address]"
      mono
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
      required
    />
    <AccessFields />
    <div className={styles.action}>
      <SubmitButton size="lg" working="Checking…">
        Check and save
      </SubmitButton>
    </div>
  </form>
);
