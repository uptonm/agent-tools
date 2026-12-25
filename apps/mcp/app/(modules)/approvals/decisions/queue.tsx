import type { PlanToStart, RunWords } from "../../../../queue/kinds";
import { Address, Name, Untrusted } from "../../../untrusted";
import request from "../request.module.css";

const count = (number: number, one: string) =>
  `${number} ${one}${number === 1 ? "" : "s"}`;

/** A plan before it starts: every task with its exact text, because the yes is for these words. */
export function PlanDetails({ details }: { details: PlanToStart }) {
  const { plan, repo, workers, tasks } = details;
  return (
    <>
      <div className={request.action}>
        <span>
          {count(tasks.length, "task")} of <Name text={plan} />, in{" "}
          <Address text={repo} />
        </span>
        <p className={request.note}>
          {workers === 1
            ? "1 worker runs at a time."
            : `Up to ${workers} workers run at once.`}{" "}
          Each one gets the text below. A second try of a task also gets what
          the first one left: its pull request, its report, and what it asked
          with your answer.
        </p>
      </div>
      {tasks.map(({ task, title, text, after }) => (
        <div key={task} className={request.action}>
          <span>
            {task}
            {after.length > 0 && `, after ${after.join(" and ")}`}
          </span>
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

const WHICH = ["First try", "Second try"];

/** A run that needs the owner: which task it is, and what each worker said. */
export function RunDetails({ details }: { details: RunWords }) {
  const { task, tries } = details;
  return tries.map(({ model, words }, index) => (
    // They stay in this order.
    <div key={WHICH[index] ?? index} className={request.action}>
      <span>
        {tries.length === 1
          ? task
          : `${task}, ${WHICH[index] ?? "another try"}`}
        : what its worker said, on {model}
      </span>
      <div className={request.text}>
        {words ? <Untrusted text={words} /> : <p>It said nothing.</p>}
      </div>
    </div>
  ));
}
