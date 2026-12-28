import {
  Button,
  Card,
  Icon,
  InlineAlert,
  TextLink,
} from "@agent-tools/design-kit";
import { PAUSED } from "../../../access/may-call";
import { findToolIn } from "../../../calls/run-tool";
import { listRunningChanges } from "../../../db/activity";
import { countWaiting, HOURS_TO_DECIDE } from "../../../db/approvals";
import { listMachines } from "../../../db/machines";
import { SubmitButton } from "../../../design/submit-button";
import { agoAfter } from "../../../server/time";
import { titleOf } from "../../../services/words";
import { toolboxes } from "../../../toolboxes";
import { AgentPlace, AgentPortrait } from "../../agent-place";
import { Name } from "../../untrusted";
import { resume } from "./actions";
import styles from "./paused.module.css";

/** That all agents are paused, what that means, and the way back. */
export async function Paused({
  userId,
  since,
}: {
  userId: string;
  since: Date;
}) {
  const [machines, running, waiting] = await Promise.all([
    listMachines(userId),
    listRunningChanges(userId),
    countWaiting(userId),
  ]);
  const signedIn = machines.filter(
    ({ revokedAt, isHomeConnection }) => !revokedAt && !isHomeConnection,
  ).length;
  return (
    <Card>
      <div className={styles.paused}>
        <div className={styles.head}>
          <Icon name="pause" size={20} color="warning" />
          <div>
            <h2>Agents and queue are paused</h2>
            <p>
              You paused them {agoAfter(since)}. No agent can look at or change
              anything until you resume. The task queue holds new starts, worker
              replies, and merges while this pause is on.
            </p>
          </div>
        </div>
        <InlineAlert
          tone="warning"
          title="Your own CLI sign-in keeps working"
          actions={
            signedIn > 0 ? (
              <Button size="sm" href="/machines">
                {signedIn === 1
                  ? "See your machine"
                  : `See your ${signedIn} machines`}
              </Button>
            ) : undefined
          }
        >
          CLI sign-ins that count as you keep working. Agent CLI sign-ins,
          including Unnamed, are paused with the MCP agents.
        </InlineAlert>
        <dl className={styles.facts}>
          {running.length > 0 && (
            <div>
              <dt>Already running</dt>
              <dd>
                {running.length === 1
                  ? "1 change had started, and can't be stopped. "
                  : `${running.length} changes had started, and can't be stopped. `}
                <TextLink inline href="/activity">
                  Activity
                </TextLink>{" "}
                shows how {running.length === 1 ? "it ends" : "they end"}.
                <ul>
                  {running.map(
                    ({ id, tool, agent, agentReturnsTo, agentPicture }) => (
                      <li key={id}>
                        <span>{describeTool(tool)}, by</span>{" "}
                        <AgentPortrait
                          name={agent}
                          origin={agentReturnsTo}
                          picture={agentPicture}
                        />
                        <Name text={agent} />{" "}
                        <AgentPlace text={agentReturnsTo} isAfterName />
                      </li>
                    ),
                  )}
                </ul>
              </dd>
            </div>
          )}
          {waiting > 0 && (
            <div>
              <dt>Approvals</dt>
              <dd>
                <TextLink inline href="/approvals">
                  {waiting === 1
                    ? "1 waits for you"
                    : `${waiting} wait for you`}
                </TextLink>
                {waiting === 1
                  ? `, and stays there. You can deny it now, and approve it once you resume. It still runs out after ${HOURS_TO_DECIDE} hours.`
                  : `, and stay there. You can deny them now, and approve them once you resume. They still run out after ${HOURS_TO_DECIDE} hours.`}
              </dd>
            </div>
          )}
          <div>
            <dt>Settings</dt>
            <dd>
              Stay as they are. Resuming clears the combined pause. Individual
              pauses and a separate pause of all sign-ins stay in effect.
            </dd>
          </div>
          <div>
            <dt>Agents hear</dt>
            <dd>"{PAUSED}"</dd>
          </div>
        </dl>
        <form action={resume} className={styles.end}>
          <SubmitButton
            size="lg"
            variant="primary"
            icon="play"
            className="main-action"
            working="Resuming…"
          >
            Resume agents and queue
          </SubmitButton>
        </form>
      </div>
    </Card>
  );
}

/** "Create issue in Linear". */
function describeTool(name: string): string {
  const toolbox = findToolIn(toolboxes, name)?.toolbox;
  return toolbox
    ? `${titleOf(toolbox.service, name)} in ${toolbox.label}`
    : "An unknown tool";
}
