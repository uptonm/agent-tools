import {
  Button,
  Divider,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import type { SavedSetup } from "../../../db/home-box-setups";
import { Fold } from "../../../design/fold";
import { Stack } from "../../../design/page";
import { TitledCard } from "../../../design/titled-card";
import { isSetupOffered } from "../../../home-box/setup/run";
import { Command } from "./command";
import type { MachineChoice } from "./machine-field";
import styles from "./setup.module.css";
import { Leftovers, SetupWithCloudflare } from "./setup-with-cloudflare";
import { TunnelByHand } from "./tunnel-by-hand";

const GUIDE =
  "https://github.com/uptonm/agent-tools/blob/main/docs/setup.md#home-connection-by-hand";

/** What was picked before, when the owner comes back to change it. */
export interface Chosen {
  machineId?: string | undefined;
  hostname?: string | undefined;
}

/** `choice` is what the owner has to decide themselves. Usually nothing: then there's only the command. */
export function Setup({
  machines,
  last,
  chosen,
  choice,
}: {
  machines: MachineChoice[];
  last: SavedSetup | undefined;
  chosen: Chosen;
  choice: "address" | "tunnel" | undefined;
}) {
  const isOffered = isSetupOffered();
  if (isOffered && last?.isBusy) {
    return (
      <InlineAlert>
        A setup is running. Look again in a few minutes.
      </InlineAlert>
    );
  }
  const shown = isOffered ? choice : choice && "tunnel";
  const withCloudflare = (
    <SetupWithCloudflare machines={machines} chosen={chosen} />
  );
  const tunnel = <TunnelByHand machines={machines} chosen={chosen.machineId} />;
  return (
    <Stack>
      {isOffered && last?.made && <Leftovers tag={last.made.tag} />}
      {shown === undefined ? (
        <Command machines={machines} />
      ) : shown === "address" ? (
        <TitledCard title="The machine, and an address for it">
          {withCloudflare}
        </TitledCard>
      ) : (
        <TitledCard title="The tunnel to it">{tunnel}</TitledCard>
      )}
      <Fold title="Set it up by hand">
        <Stack>
          <TextLink href={GUIDE} external>
            Every step is in the guide on GitHub
          </TextLink>
          {machines.length === 0 ? (
            <InlineAlert
              title="No machine is signed in yet"
              actions={<Button href="/machines">Add a machine</Button>}
            >
              Home Connection runs on one of your machines at home. Add that one
              first.
            </InlineAlert>
          ) : (
            <>
              {isOffered && shown !== "address" && (
                <>
                  {withCloudflare}
                  <Divider />
                </>
              )}
              {shown !== "tunnel" && (
                <>
                  <h3 className={styles.heading}>With a tunnel of your own</h3>
                  {tunnel}
                </>
              )}
            </>
          )}
        </Stack>
      </Fold>
    </Stack>
  );
}
