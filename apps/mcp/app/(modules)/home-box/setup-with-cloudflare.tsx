import { nameOf } from "@agent-tools/cloudflare/home-box";
import { Button, InlineAlert, InlineCode } from "@agent-tools/design-kit";
import type { SavedSetup } from "../../../db/home-box-setups";
import { TextField } from "../../../design/field";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { forget } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";
import styles from "./setup.module.css";

/** The first step: which machine and which address. The next page shows what it will make. */
export function SetupWithCloudflare(props: {
  machines: MachineChoice[];
  last: SavedSetup | undefined;
  chosen: { machineId?: string | undefined; hostname?: string | undefined };
}) {
  const { machines, last, chosen } = props;
  if (last?.isBusy) {
    return (
      <InlineAlert>
        A setup is running. Look again in a few minutes.
      </InlineAlert>
    );
  }
  return (
    <>
      {last?.made && <Leftovers tag={last.made.tag} />}
      <TitledCard title="2. The machine, and an address for it">
        <form action="/home-box/cloudflare" className={styles.fields}>
          <MachineField machines={machines} chosen={chosen.machineId} />
          <TextField
            label="Address"
            name="hostname"
            placeholder="home-box.[your domain]"
            help="A new name in a domain that you have on Cloudflare. You won't open it yourself."
            defaultValue={chosen.hostname}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            required
          />
          <div className={styles.action}>
            <Button type="submit" size="lg" variant="primary">
              Show what it will make
            </Button>
          </div>
        </form>
      </TitledCard>
    </>
  );
}

function Leftovers({ tag }: { tag: string }) {
  return (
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
}
