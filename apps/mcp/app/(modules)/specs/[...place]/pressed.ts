import { linkToGitHub } from "../../../../decisions/ending";
import type { Ending } from "../../../../decisions/kind";
import type { PutBack } from "../../../../repo-texts/save";
import { endingOf } from "../../../../suggestions/home";

/** What came of a press, unless it just worked and the mark is gone. */
export interface Pressed {
  readonly problem?: string;
  /** Why there was nothing to do. The page has no mark then. */
  readonly needless?: string;
  /** For what isn't in the repo yet. Never in the page's address, because anybody can make one of those. */
  readonly ending?: Ending;
}

/** What to say after a press that ran. False is when the owner saw something older. */
export function pressedOf(done: PutBack): Pressed {
  if (done === true) return {};
  if (done === "already") {
    return {
      needless: "The repo already has what you approved. Nothing was changed.",
    };
  }
  if (done) {
    const { line, link } = endingOf(done);
    return { ending: { line, link: linkToGitHub(link) } };
  }
  return { problem: "It has changed since you opened this page." };
}
