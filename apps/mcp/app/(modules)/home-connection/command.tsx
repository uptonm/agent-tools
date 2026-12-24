import { CopyField, TextLink } from "@agent-tools/design-kit";
import { Stack } from "../../../design/page";
import { TitledCard } from "../../../design/titled-card";
import { INSTALL_BOX } from "../../../home-box/problems";
import { look } from "./actions";
import { AwaitMachine } from "./await-machine";
import type { MachineChoice } from "./machine-field";
import styles from "./setup.module.css";

/** All that the owner does at home. The link that the command shows leads back here, with its machine. */
export const Command = ({ machines }: { machines: MachineChoice[] }) => (
  <TitledCard title="On the machine at home">
    <Stack>
      <p className={styles.text}>
        Run this on a Linux machine that's always on. It shows what it will
        make, asks once, and gives you a link to go on with.
      </p>
      <CopyField label="Command" value={INSTALL_BOX} />
      <AwaitMachine machines={machines} check={look} />
      <noscript>
        <p className={styles.text}>
          Without JavaScript, this page doesn't notice the machine. The link
          that the command shows works all the same.
        </p>
      </noscript>
      <p className={styles.text}>
        No agent-tools there yet?{" "}
        <TextLink href="/machines" inline>
          Add the machine
        </TextLink>{" "}
        first.
      </p>
    </Stack>
  </TitledCard>
);
