import {
  Accordion,
  Button,
  InlineAlert,
  InlineCode,
} from "@agent-tools/design-kit";
import type { SavedSetup } from "../../../db/home-box-setups";
import { TextField } from "../../../design/field";
import { Stack } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { isSetupOffered } from "../../../home-box/setup/run";
import { AccessFields } from "./access-fields";
import { setUp } from "./actions";
import { type MachineChoice, MachineField } from "./machine-field";
import styles from "./setup.module.css";
import { SetupWithCloudflare } from "./setup-with-cloudflare";

interface Props {
  machines: MachineChoice[];
  last: SavedSetup | undefined;
  /** What was picked before, when the user comes back to change it. */
  chosen: { machineId?: string | undefined; hostname?: string | undefined };
}

export function Setup({ machines, last, chosen }: Props) {
  if (machines.length === 0) {
    return (
      <InlineAlert
        title="No machine is signed in yet"
        actions={
          <Button href="/machines" variant="primary">
            Add a machine
          </Button>
        }
      >
        Home Connection runs on one of your machines at home. Add that one
        first.
      </InlineAlert>
    );
  }
  const isOffered = isSetupOffered();
  return (
    <Stack>
      <TitledCard title="1. On the machine at home">
        <p className={styles.text}>
          Install <InlineCode>cloudflared</InlineCode>, run{" "}
          <InlineCode>agent-tools login</InlineCode>, then{" "}
          <InlineCode>agent-tools serve</InlineCode>. The steps are in{" "}
          <InlineCode>docs/setup.md</InlineCode>.
        </p>
      </TitledCard>
      {isOffered ? (
        <>
          <SetupWithCloudflare
            machines={machines}
            last={last}
            chosen={chosen}
          />
          <Accordion
            items={[
              {
                title: "Or make the tunnel by hand",
                children: <ByHand machines={machines} />,
              },
            ]}
          />
        </>
      ) : (
        <TitledCard title="2. The tunnel to it">
          <ByHand machines={machines} />
        </TitledCard>
      )}
    </Stack>
  );
}

function ByHand({ machines }: Pick<Props, "machines">) {
  return (
    <form action={setUp} className={styles.fields}>
      <p className={styles.text}>
        Point a Cloudflare Tunnel at the machine, behind Cloudflare Access, then
        fill these in. The steps are in <InlineCode>docs/setup.md</InlineCode>.
        The agent-tools token is made for you.
      </p>
      <MachineField machines={machines} />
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
}
