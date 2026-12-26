import { TextLink } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import { LONGEST_SENTENCE } from "../../../../decisions/kind";
import { Fold } from "../../../../design/fold";
import { TitledCard } from "../../../../design/titled-card";
import { repoOf } from "../../../../queue/github";
import type {
  PausedPlan,
  PlanToStart,
  RunWords,
  ToMerge,
} from "../../../../queue/kinds";
import { TaskLabels } from "../../../task-labels";
import { Address, Name, Untrusted, UntrustedLine } from "../../../untrusted";
import { taskAddress } from "../../tasks/task-address";
import { ApprovalOption, Brief } from "../brief";
import request from "../request.module.css";
import { ProviderModel } from "./provider-model";

/** Where the owner goes to look at a pull request, or to merge it. A worker named it, so it's only a link when it leads to one on GitHub. */
const PullRequest = ({ url }: { url: string }) =>
  repoOf(url) === undefined ? (
    <Address text={url} />
  ) : (
    <TextLink href={url} external>
      {url.replace("https://", "")}
    </TextLink>
  );

const count = (number: number, one: string) =>
  `${number} ${one}${number === 1 ? "" : "s"}`;

/** What T3 Code's own pages call them. */
const effortName = (effort: string) =>
  effort === "xhigh"
    ? "Extra high"
    : effort.charAt(0).toUpperCase() + effort.slice(1);

function Pools({ pools }: Pick<PlanToStart, "pools">) {
  return (
    <div className={request.note}>
      {pools.map(({ name, models }) => (
        <p key={name}>
          {name} pool.{" "}
          {models.length === 0
            ? "Waiting for a model."
            : models.map(({ id, name: model, provider, effort }, index) => (
                <span key={`${provider ?? ""}/${model}`}>
                  {index > 0 && ", "}
                  <ProviderModel
                    name={model}
                    modelId={id}
                    provider={provider}
                  />
                  {provider && (
                    <>
                      {" "}
                      from <Name text={provider} />
                    </>
                  )}
                  {effort && ` on ${effortName(effort)}`}
                </span>
              ))}
        </p>
      ))}
      <p>
        The queue picks models with capacity. A pull request always has a reader
        from another model family.
      </p>
    </div>
  );
}

/** Which plan it is, for its row in the list: two that wait there are told apart by this. */
export const PlanLine = ({
  details: { plan, tasks },
}: {
  details: PlanToStart;
}) => (
  <>
    {count(tasks.length, "task")} of <Name text={plan} />
  </>
);

const planEffect = ({ adds, tasks }: PlanToStart) =>
  `Approve the text and labels of ${count(tasks.length, "task")} for the queue.${
    adds ? " Add this project to the queue with the repository shown." : ""
  }`;

export function PlanChoices({
  plan,
  approve,
  decline,
}: {
  plan: PlanToStart;
  approve: ReactNode;
  decline: ReactNode;
}) {
  return (
    <div className={request.options}>
      {approve && (
        <ApprovalOption
          label="Approve"
          effect={
            plan.isRepoOff
              ? "Approve now. Workers can start when the repository is turned on."
              : "Workers can start the approved tasks as their dependencies clear."
          }
        >
          {approve}
        </ApprovalOption>
      )}
      {decline && (
        <ApprovalOption
          label="Decline"
          effect="The tasks in this request stay unapproved until someone asks again."
        >
          {decline}
        </ApprovalOption>
      )}
    </div>
  );
}

/** A yes is for every task's exact text and labels. */
export function PlanDetails({ details }: { details: PlanToStart }) {
  const {
    plan,
    repo,
    adds,
    isRepoOff,
    workers,
    usesFleet,
    pools,
    tasks,
    brief,
  } = details;
  return (
    <Brief
      facts={[
        {
          label: "Why",
          value: brief?.reason ? (
            <Untrusted text={brief.reason} whole />
          ) : (
            `This project has ${count(tasks.length, "task")} awaiting your approval.`
          ),
        },
        { label: "Effect", value: planEffect(details) },
        {
          label: "Risk and undo",
          value: (
            <>
              Workers open and may merge pull requests after the required checks
              pass. You can pause work that hasn’t started. Owner-only merges
              still come here.
              {brief?.risk && <Untrusted text={brief.risk} whole />}
            </>
          ),
        },
        ...(brief?.recommendation
          ? [
              {
                label: "Worker’s advice",
                value: <Untrusted text={brief.recommendation} whole />,
              },
            ]
          : []),
        {
          label: "Repository",
          value: <Address text={repo} isWhole />,
        },
        ...(isRepoOff
          ? [
              {
                label: "Queue",
                value: (
                  <>
                    The repository is off. Your approval counts once you turn it
                    on from{" "}
                    <TextLink href="/connectors/github">GitHub’s page</TextLink>
                    .
                  </>
                ),
              },
            ]
          : []),
      ]}
      evidence={
        <>
          {brief?.evidence && (
            <TitledCard title="Evidence">
              <Untrusted text={brief.evidence} whole canTap />
            </TitledCard>
          )}
          <TitledCard title="Tasks in this plan">
            <p className="ls-help">
              <Name text={plan} isWhole />
            </p>
            <ol>
              {tasks.map(
                ({ task, title, text, after, labels, primaryOnly }) => (
                  <li key={task}>
                    <Fold title={title}>
                      <p>
                        {task}
                        {after.length > 0 && `, after ${after.join(" and ")}`}
                        {primaryOnly && " · Primary machine only"}
                      </p>
                      <div className={request.text}>
                        <Untrusted text={title} />
                      </div>
                      <TaskLabels labels={labels} />
                      <div className={request.text}>
                        {text ? (
                          <Untrusted text={text} />
                        ) : (
                          <p>It has no text.</p>
                        )}
                      </div>
                    </Fold>
                  </li>
                ),
              )}
            </ol>
          </TitledCard>
          <Fold title="How the plan runs">
            {adds && (
              <p>
                An agent picked this repository for a project that is new to the
                queue.
              </p>
            )}
            <p>
              {usesFleet
                ? `The primary machine has ${count(workers, "worker place")}. Work that can run elsewhere also uses free places on other registered machines.`
                : workers === 1
                  ? "1 worker runs at a time."
                  : `Up to ${workers} workers run at once.`}{" "}
              Each gets its task text. A retry also gets the previous pull
              request, report, and the full question with your answer.
            </p>
            <Pools pools={pools} />
          </Fold>
        </>
      }
    />
  );
}

const TRIES = ["First try", "Second try"];
const READERS = ["First reader", "Second reader"];

/** What each of them said about one task, in their order: a task's workers, or a pull request's readers. */
function Said({
  details,
  who,
}: {
  details: RunWords;
  who: "worker" | "reader";
}) {
  const { task, tries } = details;
  const which = who === "worker" ? TRIES : READERS;
  return tries.map(({ model, words }, index) => (
    // They stay in this order.
    <div key={which[index] ?? index} className={request.action}>
      <span>
        {tries.length === 1
          ? task
          : `${task}, ${which[index] ?? `another ${who}`}`}
        : what its {who} said, on <ProviderModel name={model} />
      </span>
      <div className={request.text}>
        {words ? <Untrusted text={words} /> : <p>It said nothing.</p>}
      </div>
    </div>
  ));
}

/** A run that needs the owner: which task it is, and what each worker said. */
export const RunDetails = ({ details }: { details: RunWords }) => (
  <>
    <Said details={details} who="worker" />
    {details.approvalId && (
      <TextLink href={`/approvals/${details.approvalId}`}>
        View the approval
      </TextLink>
    )}
  </>
);

/** A worker can end its question with an Options section of two to four bullets. */
export function questionOptions(details: RunWords | undefined): string[] {
  const original = details?.tries.at(-1)?.words.trimEnd() ?? "";
  const sections = original.split(/(?:^|\n)Options:[ \t]*\r?\n/u);
  if (sections.length < 2) return [];
  const lines = sections.at(-1)?.split(/\r?\n/u) ?? [];
  if (lines.length < 2 || lines.length > 4) return [];
  const replies = lines.map(
    (line) => line.match(/^[-*] +(.+)$/u)?.[1]?.trim() ?? "",
  );
  return replies.every((reply) => reply && reply.length <= LONGEST_SENTENCE) &&
    new Set(replies).size === replies.length
    ? replies
    : [];
}

export function RunQuestion({ details }: { details: RunWords }) {
  const last = details.tries.at(-1);
  return (
    <>
      <div className={request.action}>
        <span>
          Original question{" "}
          {last && (
            <>
              from <ProviderModel name={last.model} />
            </>
          )}
        </span>
        <div className={request.text}>
          {last?.words ? (
            <Untrusted text={last.words} canTap />
          ) : (
            <p>The worker stopped before reporting a question.</p>
          )}
        </div>
      </div>
      <TitledCard title="Task context">
        <TextLink href={taskAddress(details.task)}>
          Open task {details.task}
        </TextLink>
        {details.taskText && (
          <details className={request.next}>
            <summary>Task text sent with the answer</summary>
            <Untrusted text={details.taskText} />
          </details>
        )}
      </TitledCard>
    </>
  );
}

export function RunQuestionLine({ details }: { details: RunWords }) {
  const first = details.tries.at(-1)?.words.trim().split("\n", 1)[0];
  return first ? <UntrustedLine text={first} /> : "The worker stopped";
}

/** A pull request that two readers didn't find right: what each of them said. */
export const ReadDetails = ({ details }: { details: RunWords }) =>
  details.savedFindings ? (
    <div className={request.action}>
      <span>What the readers said about {details.task}</span>
      <div className={request.text}>
        <Untrusted text={details.savedFindings} />
      </div>
    </div>
  ) : (
    <Said details={details} who="reader" />
  );

const WHY: Record<PausedPlan["why"], string> = {
  "taken back":
    "They failed twice, so the queue took the merge back with a revert. The task is tried again once you go on.",
  "red before":
    "They hadn't passed on the commit before it, or it had none, so nothing was taken back.",
  "merged after":
    "They failed twice, and something else was merged after it, so nothing was taken back.",
  "not run again":
    "The queue couldn't run them again, so nothing was taken back.",
  "only yours":
    "They failed twice. This pull request changes files in .github, or GitHub doesn't list every file that it changes, so the queue doesn't take it back either. Only you can, on GitHub.",
  "no revert":
    "They failed twice, and GitHub couldn't make the revert, mostly because of a conflict. Nothing was taken back.",
  "not known":
    "They failed twice, and nobody knows whether the queue's revert went through. Look at the main branch. The task isn't done, and needs your yes again.",
};

/** A merge of the queue's after which the main branch's checks failed, and what became of it. */
export function PausedDetails({ details }: { details: PausedPlan }) {
  const { task, pullRequest, why } = details;
  return (
    <div className={request.action}>
      <span>
        {task}: <PullRequest url={pullRequest} />
      </span>
      <p className={request.note}>
        The checks on the main branch failed after this pull request merged.{" "}
        {WHY[why]} Nothing of this plan starts or is merged until you say to go
        on.
      </p>
    </div>
  );
}

/** A pull request that only the owner can merge. */
export function MergeDetails({ details }: { details: ToMerge }) {
  const { task, pullRequest, added } = details;
  return (
    <div className={request.action}>
      <span>
        {task}: <PullRequest url={pullRequest} />
      </span>
      {added === undefined ? (
        <p className={request.note}>
          This pull request changes files in .github, which decide what the
          repo's checks do and how it deploys, or GitHub doesn't list every file
          that it changes. If it's right and the required checks pass, merge it
          on GitHub.
        </p>
      ) : (
        <>
          <p className={request.note}>
            A worker added this task while it was on another one, and you
            haven't read it yet. This is its text. If the task and pull request
            are right and the required checks pass, merge it on GitHub.
          </p>
          <div className={request.text}>
            <Untrusted text={added} />
          </div>
        </>
      )}
    </div>
  );
}
