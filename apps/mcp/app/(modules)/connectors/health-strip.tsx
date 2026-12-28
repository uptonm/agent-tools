import type {
  Connector,
  ConnectorGrant,
  ConnectorInspection,
  GitHubCredential,
  ToolResult,
} from "@agent-tools/internal";
import type { Usage } from "../../../connectors/usage";
import type { HomeBoxState } from "../../../home-box/state";
import { agoAfter } from "../../../server/time";
import styles from "./connected.module.css";
import { pathOf } from "./draft";

export type State = "working" | "reauthorize" | "waiting" | "problem";

export interface Listed {
  connector: Connector;
  usage: Usage;
  result: ToolResult;
  account: string | undefined;
  state: State;
  missing: readonly ConnectorGrant[];
  permissions: ConnectorInspection | undefined;
  notifications?: GitHubCredential | undefined;
}

const labels = {
  working: "Working",
  reauthorize: "Needs reauthorization",
  waiting: "Waiting on Home Connection",
  problem: "Needs attention",
} satisfies Record<State, string>;

export function HealthStrip({
  groups,
  home,
  checkedAt,
}: {
  groups: Record<State, Listed[]>;
  home: HomeBoxState | undefined;
  checkedAt: Date;
}) {
  const { working, reauthorize, waiting, problem } = groups;
  const groupsInOrder = [working, reauthorize, waiting, problem];
  const all = groupsInOrder.flat();
  return (
    <section className={styles.health} aria-label="Connection health">
      <div className={styles.healthNumbers}>
        <span>
          <strong>
            {working.length} of {all.length}
          </strong>{" "}
          working
        </span>
        {groupsInOrder.slice(1).map((group) => {
          const state = group[0]?.state;
          if (!state) return null;
          return (
            <span key={state} data-state={state}>
              <i aria-hidden="true" />
              {group.length}{" "}
              {state === "waiting" && !home
                ? "waiting for Home Connection setup"
                : state === "waiting"
                  ? "waiting on Home Connection"
                  : `${group.length === 1 ? "needs" : "need"} ${state === "reauthorize" ? "reauthorization" : "attention"}`}
            </span>
          );
        })}
        <time className={styles.checked} dateTime={checkedAt.toISOString()}>
          Checked {agoAfter(checkedAt)}
        </time>
      </div>
      <nav className={styles.track} aria-label="Connector status by service">
        {all.map(({ connector, state, result, notifications }) => {
          const label =
            result.ok && notifications && notifications.state === "blocked"
              ? `Partially available · Repository notifications · ${notifications.reason}`
              : state === "working" && notifications
                ? "App connected"
                : labels[state];
          return (
            <a
              key={connector.service}
              data-state={state}
              href={
                state === "waiting"
                  ? "/home-connection"
                  : pathOf(connector.service)
              }
              title={`${connector.label} · ${label}`}
            >
              <span className="ls-sr">
                {connector.label} · {label}
              </span>
            </a>
          );
        })}
      </nav>
    </section>
  );
}
