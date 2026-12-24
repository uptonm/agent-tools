import { nameOf, USUAL_NAME } from "@agent-tools/cloudflare/home-box";
import { Button, InlineAlert, InlineCode } from "@agent-tools/design-kit";
import { TextField } from "../../../design/field";
import { SubmitButton } from "../../../design/submit-button";
import { forget } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";
import styles from "./setup.module.css";

/** Which machine and which address, for when the usual ones don't fit. The next page shows what it will make. */
export const SetupWithCloudflare = (props: {
  machines: MachineChoice[];
  chosen: { machineId?: string | undefined; hostname?: string | undefined };
}) => (
  <form action="/home-connection/cloudflare" className={styles.fields}>
    <MachineField machines={props.machines} chosen={props.chosen.machineId} />
    <TextField
      label="Address"
      name="hostname"
      placeholder={`${USUAL_NAME}.[your domain]`}
      help="A new name in a domain that you have on Cloudflare. Leave it empty for this one. You won't open it yourself."
      defaultValue={props.chosen.hostname}
      autoComplete="off"
      autoCapitalize="off"
      spellCheck={false}
    />
    <div className={styles.action}>
      <Button type="submit" size="lg" variant="primary">
        Show what it will make
      </Button>
    </div>
  </form>
);

export const Leftovers = ({ tag }: { tag: string }) => (
  <InlineAlert
    tone="warning"
    actions={
      <form action={forget}>
        <SubmitButton>Forget them</SubmitButton>
      </form>
    }
  >
    <p>
      The last setup's tunnel, DNS record, application and service token may
      still be on Cloudflare, named <InlineCode>{nameOf(tag)}</InlineCode>. A
      new setup deletes them first. If you forget them, no setup touches them,
      and you can delete them there.
    </p>
  </InlineAlert>
);
