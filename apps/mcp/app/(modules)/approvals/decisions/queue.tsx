import { TextLink } from "@agent-tools/design-kit";
import { repoOf } from "../../../../queue/github";
import type {
  PausedPlan,
  PlanToStart,
  RunWords,
  ToMerge,
} from "../../../../queue/kinds";
import { TaskLabels } from "../../../task-labels";
import { Address, Name, Untrusted } from "../../../untrusted";
import request from "../request.module.css";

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
            : models.map(({ name: model, provider, effort }, index) => (
                <span key={`${provider ?? ""}/${model}`}>
                  {index > 0 && ", "}
                  <Name text={model} />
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

/** A plan before it starts: what the one press does, and every task with its exact text, because the yes is for these words. */
export function PlanDetails({ details }: { details: PlanToStart }) {
  const { plan, repo, adds, isRepoOff, workers, pools, tasks } = details;
  return (
    <>
      <div className={request.action}>
        <span>
          {count(tasks.length, "task")} of <Name text={plan} isWhole />, in{" "}
          <Address text={repo} isWhole />
        </span>
        <p className={request.note}>
          {adds
            ? "This project isn't in your queue yet. “Start it” adds it with this repo, which an agent picked. Workers write there, and the queue merges each pull request by itself, once a second reader found it fine and its checks passed."
            : "Workers write in this repo. The queue merges each pull request there by itself, once a second reader found it fine and its checks passed."}
        </p>
        {isRepoOff && (
          <p className={request.note}>
            That repo is off, so nothing starts there until you turn it on, on{" "}
            <TextLink href="/connectors/github">GitHub's page</TextLink>. Your
            yes counts from then on.
          </p>
        )}
        <p className={request.note}>
          {workers === 1
            ? "1 worker runs at a time."
            : `Up to ${workers} workers run at once.`}{" "}
          Each one gets the text below. A second try of a task also gets what
          the first one left: its pull request, its report, and what it asked
          with your answer.
        </p>
        <Pools pools={pools} />
        <p className={request.note}>
          Starting this plan approves the text and labels shown for each task.
        </p>
      </div>
      {tasks.map(({ task, title, text, after, labels }) => (
        <div key={task} className={request.action}>
          <span>
            {task}
            {after.length > 0 && `, after ${after.join(" and ")}`}
          </span>
          <TaskLabels labels={labels} />
          <div className={request.text}>
            <Untrusted text={title} />
          </div>
          <div className={request.text}>
            {text ? <Untrusted text={text} /> : <p>It has no text.</p>}
          </div>
        </div>
      ))}
    </>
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
        : what its {who} said, on {model}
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
        The checks on the main branch failed after the queue merged this pull
        request. {WHY[why]} Nothing of this plan starts or is merged until you
        say to go on.
      </p>
    </div>
  );
}

/** A pull request that the queue never merges by itself: it changes the workflows or the rest of .github, or a worker added its task. */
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
          that it changes. A second reader found it fine and its checks passed,
          but the queue never merges that by itself. If it's right, merge it on
          GitHub, and the task goes on from there.
        </p>
      ) : (
        <>
          <p className={request.note}>
            A worker added this task while it was on another one, and you
            haven't read it yet. This is its text. A second reader found its
            pull request fine and its checks passed, but the queue never merges
            such a task by itself. If the task and the pull request are right,
            merge it on GitHub, and the task goes on from there.
          </p>
          <div className={request.text}>
            <Untrusted text={added} />
          </div>
        </>
      )}
    </div>
  );
}
