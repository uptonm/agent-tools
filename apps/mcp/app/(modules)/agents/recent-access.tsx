import { Card, TextLink } from "@agent-tools/design-kit";
import { findShownTool } from "../../../calls/run-tool";
import { listCalls } from "../../../db/activity";
import { listAgentAccess } from "../../../db/agent-access";
import { ago } from "../../../server/time";
import { titleOf } from "../../../services/words";
import { Name } from "../../untrusted";
import { IdentityMark } from "./identity";
import styles from "./roster.module.css";

const events = {
  allowed: "Allowed sign-in",
  permissions: "Changed permissions",
  paused: "Paused sign-in",
  resumed: "Resumed sign-in",
  disconnected: "Disconnected sign-in",
  declined: "Declined sign-in",
};

export async function RecentAccess({
  userId,
  agentId,
}: {
  userId: string;
  agentId?: string;
}) {
  const [changes, history] = await Promise.all([
    listAgentAccess(userId, agentId),
    listCalls(userId, { agentId, limit: 5 }),
  ]);
  const rows = [
    ...changes.map((change) => ({
      at: change.createdAt,
      id: change.id,
      change,
    })),
    ...history.map((call) => ({ at: call.createdAt, id: call.id, call })),
  ]
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 5);
  return (
    <section className={styles.timeline}>
      <header className={styles.sectionHead}>
        <h2>Recent access</h2>
        <TextLink href={agentId ? `/activity?actor=${agentId}` : "/activity"}>
          Activity
        </TextLink>
      </header>
      <Card flush>
        {rows.length ? (
          <ol>
            {
              await Promise.all(
                rows.map(async (row) => {
                  if ("change" in row) {
                    const { kind, name, actor, actorOrigin, actorPicture } =
                      row.change;
                    return (
                      <li key={row.id}>
                        <IdentityMark
                          owner={!actor}
                          name={actor}
                          picture={actorPicture}
                          origin={actorOrigin ?? undefined}
                          small
                        />
                        <div>
                          <strong>{events[kind]}</strong>
                          <p>
                            {actor ? <Name text={actor} /> : "You"} ·{" "}
                            <Name text={name} />
                          </p>
                        </div>
                        <span className="ls-time">{ago(row.at)}</span>
                      </li>
                    );
                  }
                  const {
                    tool,
                    agent,
                    agentReturnsTo,
                    agentPicture,
                    model,
                    errorCode,
                  } = row.call;
                  const found = await findShownTool(tool);
                  const title =
                    found &&
                    (found.tool.title ?? titleOf(found.toolbox.service, tool));
                  return (
                    <li key={row.id}>
                      <IdentityMark
                        origin={agentReturnsTo ?? undefined}
                        model={model ?? undefined}
                        owner={!agent}
                        name={agent}
                        picture={agentPicture}
                        small
                      />
                      <div>
                        <strong>{title ?? "Tool call"}</strong>
                        <p>
                          {agent ? <Name text={agent} /> : "You"} ·{" "}
                          {errorCode === "approval_required"
                            ? "Asked first"
                            : errorCode === "not_allowed"
                              ? "Refused"
                              : errorCode
                                ? "Did not complete"
                                : "Allowed"}
                        </p>
                      </div>
                      <span className="ls-time">{ago(row.at)}</span>
                    </li>
                  );
                }),
              )
            }
          </ol>
        ) : (
          <p className={styles.noHistory}>No recent access.</p>
        )}
      </Card>
    </section>
  );
}
