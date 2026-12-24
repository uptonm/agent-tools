import { Button, Icon, InlineAlert, TextLink } from "@agent-tools/design-kit";
import { Suspense } from "react";
import { type HomeBoxState, readHomeBox } from "../../../home-box/state";
import { lengthOf } from "../../../server/time";
import styles from "./home.module.css";

const THROUGH = "Through your Home Connection";

/** After the name of a local connector. A line below the list says what it means. */
export function HomeMark() {
  return (
    <span className={styles.mark} title={THROUGH}>
      <Icon name="home" size={14} label={THROUGH} />
    </span>
  );
}

const wordOf = ({ isOnline, isStarting }: HomeBoxState) =>
  isOnline ? "online" : isStarting ? "starting" : "offline";

async function HomeState({ userId }: { userId: string }) {
  const home = await readHomeBox(userId);
  if (home) return `, which is ${wordOf(home)}`;
  return (
    <>
      .{" "}
      <TextLink href="/home-connection" inline>
        Set it up
      </TextLink>
    </>
  );
}

/** What the mark means, and how the Home Connection is doing. */
export function HomeLegend({
  userId,
  verb,
}: {
  userId: string;
  verb: "Through" | "Needs";
}) {
  return (
    <p className={`ls-help ${styles.legend}`}>
      <Icon name="home" size={14} />
      <span>
        {`${verb} your Home Connection`}
        <Suspense>
          <HomeState userId={userId} />
        </Suspense>
      </span>
    </p>
  );
}

/** Why no local connector works right now. Nothing when the Home Connection is there. */
export async function HomeProblem({ userId }: { userId: string }) {
  const home = await readHomeBox(userId);
  if (!home || home.isOnline) return null;
  const { machine, lastSeenAt } = home.box;
  if (home.isStarting) {
    return (
      <InlineAlert title="Home Connection is starting">
        {`Waiting for ${machine.name} to open the tunnel. That takes a minute or two.`}
      </InlineAlert>
    );
  }
  const since = lastSeenAt
    ? `for ${lengthOf(Date.now() - lastSeenAt.getTime())}`
    : "yet";
  return (
    <InlineAlert
      tone="danger"
      title="Home Connection is offline"
      actions={
        <Button
          href="/home-connection"
          variant="primary"
          className="main-action"
        >
          Fix Home Connection
        </Button>
      }
    >
      {`${machine.name} hasn't answered ${since}. Local connectors wait until it's back.`}
    </InlineAlert>
  );
}
