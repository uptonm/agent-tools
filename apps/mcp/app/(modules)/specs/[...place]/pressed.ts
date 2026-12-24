import { linkToGitHub } from "../../../../decisions/ending";
import type { Ending } from "../../../../decisions/kind";
import { endingOf, type Proposed } from "../../../../suggestions/home";

/** What came of a press, unless the mark is gone. */
export interface Pressed {
  readonly problem?: string;
  /** For what isn't in the repo yet. Never in the page's address, because anybody can make one of those. */
  readonly ending?: Ending;
}

/** What to say after a press that ran. False is when the owner saw something older. */
export function pressedOf(done: boolean | Proposed): Pressed {
  if (done === true) return {};
  if (done) {
    const { line, link } = endingOf(done);
    return { ending: { line, link: linkToGitHub(link) } };
  }
  return { problem: "It has changed since you opened this page." };
}
