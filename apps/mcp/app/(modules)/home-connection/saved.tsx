import {
  CopyField,
  DescriptionList,
  InlineAlert,
  InlineCode,
  PageHeader,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { Stack } from "../../../design/page";
import { TitledCard } from "../../../design/titled-card";
import { availability } from "../../../home-box/availability";
import {
  EXPLANATIONS,
  INSTALL_BOX,
  UPGRADE_BOX,
} from "../../../home-box/problems";
import { isOutdated } from "../../../home-box/request";
import { findGuard } from "../../../home-box/send";
import { type HomeBoxState, readHomeBox } from "../../../home-box/state";
import { Name } from "../../untrusted";
import { listEntries } from "../connectors/entries";
import { checkBox } from "./actions";
import { CheckButton } from "./check-button";
import { LocalConnectors, readDevices } from "./devices";
import { FindList } from "./find-list";
import { ConnectionEvents, ConnectionHealth } from "./health";
import { ConnectionChange, Locks, RemoveConnection } from "./locks";
import styles from "./overview.module.css";
import { UNGUARDED } from "./texts";
import { readWaitingWork, WaitingWork } from "./waiting-work";

/** How Home Connection is doing, once there is one. */
export async function Saved({
  userId,
  address,
  alerts,
  change,
}: {
  userId: string;
  address: string;
  alerts: ReactNode;
  change?: string;
}) {
  const [home, guard, entries] = await Promise.all([
    readHomeBox(userId),
    findGuard(address),
    listEntries(userId),
  ]);
  if (!home) return null;

  const { box, sent, isOnline, isStarting, isUnfinished } = home;
  const problem = "problem" in sent ? sent.problem : null;
  const isOffline = !isOnline && !isStarting && !isUnfinished;
  const noConnection =
    problem === "no-answer" || problem === "tunnel" || problem === "serve";
  const [devices, work] = await Promise.all([
    readDevices(userId, entries, isOnline),
    isOffline ? readWaitingWork(userId) : [],
  ]);
  const now = Date.now();
  const history = availability(home.health?.observations ?? [], now);
  const name = <Name text={box.machine.name} />;
  return (
    <>
      <div className={styles.header}>
        <PageHeader
          title="Home Connection"
          breadcrumb={<h1 className="t">Home Connection</h1>}
          meta={
            <span
              className={styles.pageState}
              data-state={
                isOnline
                  ? "online"
                  : isStarting || isUnfinished
                    ? "starting"
                    : "offline"
              }
            >
              <StatusIndicator
                tone={
                  isOnline
                    ? "success"
                    : isUnfinished
                      ? "warning"
                      : isStarting
                        ? undefined
                        : "danger"
                }
                busy={isStarting}
              >
                {isOnline
                  ? "Online"
                  : isStarting
                    ? "Starting"
                    : isUnfinished
                      ? "Not finished"
                      : "Offline"}
              </StatusIndicator>
            </span>
          }
          actions={
            <CheckButton
              check={checkBox}
              isWaiting={isStarting || isUnfinished}
              compact
            />
          }
        />
      </div>
      <div className={styles.overview}>
        <ConnectionHealth
          home={home}
          devices={devices}
          history={history}
          now={now}
        />
        {alerts}
        {guard === "none" && (
          <InlineAlert tone="danger" title="Not protected.">
            {UNGUARDED}
          </InlineAlert>
        )}
        {isStarting ? (
          <InlineAlert title="Waiting for the machine to open the tunnel">
            <p>
              {name} opens it by itself. That takes a minute or two, and this
              page checks by itself.
            </p>
          </InlineAlert>
        ) : isUnfinished ? (
          <InlineAlert tone="warning" title="The tunnel hasn't opened">
            <Stack>
              <p>
                Everything is ready on Cloudflare. Finish the setup command on{" "}
                {name}, or run it again to repair what's missing.
              </p>
              <CopyField label="Command" value={INSTALL_BOX} />
            </Stack>
          </InlineAlert>
        ) : (
          problem && (
            <InlineAlert tone="danger" title="Home Connection is offline">
              <p>
                {problem === "serve" &&
                  "Agent Tools isn't running on the machine at home. "}
                {!noConnection && `${EXPLANATIONS[problem].message} `}
                {work.length > 0 && "Local requests are waiting for approval. "}
                Cloud connectors still work.{" "}
                {noConnection && (
                  <>
                    Check that {name} is on and its Cloudflare Tunnel is
                    running, then use Check now.
                  </>
                )}
              </p>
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
        <div className={styles.lower}>
          <div className={styles.groups}>
            {isOffline ? (
              <WaitingWork work={work} />
            ) : (
              <LocalConnectors devices={devices} online={isOnline} />
            )}
            {isOnline && <FindList entries={entries} />}
          </div>
          <div className={styles.stack}>
            <ConnectionEvents
              history={history}
              machine={box.machine.name}
              now={now}
            />
            <div className={styles.groups}>
              <Connection home={home} />
              <Locks box={box} />
            </div>
            <RemoveConnection />
          </div>
        </div>
        <ConnectionChange change={change} isOurTunnel={box.isOurTunnel} />
      </div>
    </>
  );
}

function Connection({ home }: { home: HomeBoxState }) {
  const { box, sent } = home;
  return (
    <TitledCard title="Connection">
      <DescriptionList
        items={[
          { label: "Runs on", value: <Name text={box.machine.name} /> },
          {
            label: "Address",
            value: <InlineCode>{new URL(box.address).host}</InlineCode>,
          },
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
        ]}
      />
    </TitledCard>
  );
}
