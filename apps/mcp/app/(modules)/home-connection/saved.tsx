import {
  CopyField,
  DescriptionList,
  InlineAlert,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { type ReactNode, Suspense } from "react";
import { Fold } from "../../../design/fold";
import { PageTitle, PageWithRail, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import {
  EXPLANATIONS,
  INSTALL_BOX,
  UPGRADE_BOX,
} from "../../../home-box/problems";
import { isOutdated } from "../../../home-box/request";
import { findGuard } from "../../../home-box/send";
import { type HomeBoxState, readHomeBox } from "../../../home-box/state";
import { ago } from "../../../server/time";
import { checkBox, remove } from "./actions";
import { CheckButton } from "./check-button";
import { NotAnswering, Online } from "./devices";
import { FindList } from "./find-list";
import { Locks } from "./locks";
import { Path } from "./path";
import styles from "./setup.module.css";
import { UNGUARDED } from "./texts";

/** How the Home Connection is doing, once there is one. */
export async function Saved(props: {
  userId: string;
  address: string;
  alerts: ReactNode;
}) {
  const { userId, address, alerts } = props;
  const [home, guard] = await Promise.all([
    readHomeBox(userId),
    findGuard(address),
  ]);
  if (!home) return null;
  const { box, sent, isOnline, isStarting, isUnfinished } = home;
  return (
    <>
      <PageHeader title="Home Connection" isRepeated>
        <CheckButton check={checkBox} isWaiting={isStarting || isUnfinished} />
      </PageHeader>
      <PageWithRail
        top={
          <>
            <PageTitle title="Home Connection">
              {isOnline ? (
                <Suspense
                  fallback={
                    <StatusIndicator tone="success">Online</StatusIndicator>
                  }
                >
                  <Online userId={userId} />
                </Suspense>
              ) : isStarting ? (
                <StatusIndicator busy>Starting</StatusIndicator>
              ) : isUnfinished ? (
                <StatusIndicator tone="warning">Not finished</StatusIndicator>
              ) : (
                <StatusIndicator tone="danger">Offline</StatusIndicator>
              )}
            </PageTitle>
            <Stack>
              {alerts}
              {guard === "none" && (
                <InlineAlert tone="danger" title="Not protected.">
                  {UNGUARDED}
                </InlineAlert>
              )}
              {isStarting ? (
                <InlineAlert
                  title={`Waiting for ${box.machine.name} to open the tunnel`}
                >
                  That takes a minute or two, and this page checks by itself.
                </InlineAlert>
              ) : isUnfinished ? (
                <InlineAlert
                  tone="warning"
                  title={`${box.machine.name} hasn't opened the tunnel`}
                >
                  <Stack>
                    <p>
                      Everything is ready on Cloudflare. If the command below is
                      still running on that machine, finish it there. Otherwise
                      run it: it repairs what's missing, or says what's wrong.
                    </p>
                    <CopyField label="Command" value={INSTALL_BOX} />
                  </Stack>
                </InlineAlert>
              ) : (
                "problem" in sent && (
                  <InlineAlert
                    tone="danger"
                    title="Local connectors wait until it's fixed."
                  >
                    {EXPLANATIONS[sent.problem].message} Cloud connectors still
                    work.
                  </InlineAlert>
                )
              )}
              {"reply" in sent && isOutdated(sent.reply.code) && (
                <InlineAlert
                  tone="warning"
                  title="The machine at home runs an older CLI than this app."
                >
                  <Stack>
                    <p>
                      Calls still work, except for tools it doesn't have yet. To
                      update it, run this there:
                    </p>
                    <CopyField label="Command" value={UPGRADE_BOX} />
                  </Stack>
                </InlineAlert>
              )}
              <Path home={home} userId={userId} />
              {isOnline && (
                <>
                  <Suspense>
                    <NotAnswering userId={userId} />
                  </Suspense>
                  <FindList userId={userId} />
                </>
              )}
            </Stack>
          </>
        }
        rail={
          <>
            <Connection home={home} />
            <Locks box={box} />
          </>
        }
      >
        <Remove isOurTunnel={box.isOurTunnel} />
      </PageWithRail>
    </>
  );
}

function Connection({ home }: { home: HomeBoxState }) {
  const { box, sent } = home;
  return (
    <TitledCard title="Connection">
      <DescriptionList
        items={[
          { label: "Runs on", value: box.machine.name },
          { label: "Address", value: new URL(box.address).host },
          ...("reply" in sent
            ? [
                {
                  label: "Version",
                  value: isOutdated(sent.reply.code)
                    ? "Older than this app"
                    : "Same as this app",
                },
              ]
            : []),
          {
            label: "Last seen",
            value:
              "reply" in sent
                ? "Just now"
                : box.lastSeenAt
                  ? ago(box.lastSeenAt)
                  : "Never",
          },
        ]}
      />
    </TitledCard>
  );
}

function Remove({ isOurTunnel }: { isOurTunnel: boolean }) {
  return (
    <Fold title="Remove Home Connection…">
      <form action={remove} className={styles.fields}>
        <p>
          Local connectors stop working right away. What's on Cloudflare stays
          there: the tunnel, its DNS record, the application and the service
          token.{" "}
          {isOurTunnel
            ? "The next setup with Cloudflare deletes what this one made. You can also delete it there yourself."
            : "Delete them there yourself."}
        </p>
        <div>
          <SubmitButton variant="danger">Remove Home Connection</SubmitButton>
        </div>
      </form>
    </Fold>
  );
}
