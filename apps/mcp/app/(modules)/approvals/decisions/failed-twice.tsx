import { TextLink } from "@agent-tools/design-kit";
import type { FailedTwice } from "../../../../work/failed-twice";
import { Name, Untrusted } from "../../../untrusted";
import request from "../request.module.css";

const WHICH = ["First try", "Second try"];

/** How a try ended, after who it was. */
const ENDED: Record<string, string> = {
  failed: "said that it can't be done",
  "given back": "gave it back",
  "gone quiet": "wasn't heard from for 30 minutes",
  done: "said that it was done, and then the task was ready again",
};

/** Linear's own page for the task, or undefined: an address from a service could lead anywhere. */
export function linkToLinear(link: string): string | undefined {
  const url = URL.parse(link);
  if (!url) return undefined;
  const { protocol, host, username, password, href } = url;
  const isLinear =
    protocol === "https:" && host === "linear.app" && !username && !password;
  return isLinear ? href : undefined;
}

/** A task that failed twice: what it is, and what each try said at its end. */
export function FailedTwiceDetails({ details }: { details: FailedTwice }) {
  const { task, title, project, url, tries } = details;
  const link = linkToLinear(url);
  return (
    <>
      <div className={request.action}>
        <span>
          {task} in Linear
          {project !== undefined && (
            <>
              , in <Name text={project} />
            </>
          )}
        </span>
        <div className={request.text}>
          <Untrusted text={title} />
        </div>
      </div>
      {tries.map(({ by, ending, report }, index) => (
        // They stay in this order, and no try is there twice.
        <div key={WHICH[index] ?? index} className={request.action}>
          <span>
            {WHICH[index] ?? "Another try"}:{" "}
            {by === undefined ? "a machine" : <Name text={by} />}{" "}
            {ENDED[ending] ?? "ended"}
          </span>
          {report !== undefined && (
            <div className={request.text}>
              <Untrusted text={report} />
            </div>
          )}
        </div>
      ))}
      {link && (
        <p>
          <TextLink href={link} external>
            Open in Linear
          </TextLink>
        </p>
      )}
    </>
  );
}
