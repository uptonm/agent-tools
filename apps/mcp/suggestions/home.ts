import type { Ending } from "../decisions/kind";

/** What's in a place now. */
export interface CurrentText {
  /**
   * Exactly the text at `version`, and undefined only when there surely is none.
   * Somebody can save between two requests, one for the text and one for the
   * version. If the two don't belong together, what they saved is lost: the
   * next text is made from this one, and saved onto that version.
   */
  readonly text: string | undefined;
  /**
   * Another one after each change, also when there's no text: such as the
   * repo's last commit. It never comes back, not even when the text is what it
   * was before. So it can't be made from the text, as a hash of it is.
   */
  readonly version: string;
}

/** The whole text with a suggestion in it, once the owner said yes. */
export interface NextText {
  /**
   * The suggestion's own ID. The home keeps it with this change, such as in the
   * commit, so that `isSaved` finds it. An agent knows its ID too, so it only
   * counts where no agent can write it.
   */
  readonly id: string;
  readonly text: string;
  /** What `read` returned with the text that it's made from. */
  readonly version: string;
}

/** A suggestion that may be saved already. */
export interface MaybeSaved {
  readonly id: string;
  /**
   * When it was made, so nothing older has to be looked through. That's by our
   * own clock. The one where the texts are may be behind it, so look back some
   * minutes more.
   */
  readonly since: Date;
  /** What `read` has just returned, when somebody relies on it. */
  readonly version?: string;
}

/** How the owner finds one text among the others. */
export interface TextName {
  /** What it's called, such as "Backups". */
  readonly name: string;
  /**
   * Whether the owner has approved that name. Anybody can have written another
   * one, such as an agent that suggests a new text, so it's only shown as an
   * agent's words.
   */
  readonly isApproved: boolean;
  /** Which of several places it's in, such as the repo "octo/basement". */
  readonly within?: string;
}

/** It isn't in the text yet: somebody has to take it over there first, such as by merging a pull request. */
export interface Proposed {
  readonly link: string;
}

/** What the owner reads about that. It's true before somebody merges it, and after. */
export const endingOf = ({ link }: Proposed): Ending => ({
  line: "It went into a pull request, for you to merge",
  link,
});

/** Where some texts live, such as in a repo. Whoever has them says how to read and save one. */
export interface Home {
  /** Its name in `decision-kinds.ts`. Never changes. */
  readonly kind: string;
  /** What the owner calls one of its texts, such as "spec". */
  readonly noun: string;
  nameOf(userId: string, place: string): Promise<TextName>;
  /**
   * Throws when it can't tell, and a `ToolError` for a place where no text may
   * be. Agents make this run as often as they like, so it reads a copy when the
   * text is at a service with limits.
   */
  read(userId: string, place: string): Promise<CurrentText>;
  /**
   * Whether this suggestion was ever saved there, whatever became of the text
   * since. With a `version`, the home knows at least of every save up to that
   * one. Throws when it can't tell, and then nothing is saved.
   */
  isSaved(
    userId: string,
    place: string,
    suggestion: MaybeSaved,
  ): Promise<boolean>;
  /**
   * Saves it only if the place is still at that version, in one step with
   * looking at that. Otherwise it saves nothing and returns false. A try can
   * hang and get through long after others, and then the version is all that
   * stops it. Throws `NotAgain` when it surely isn't saved, and it's no use to
   * try another time.
   *
   * It isn't enough to compare the file, such as by its hash, which GitHub's
   * call to write one takes. Once the file is back to what it was, a try that
   * hangs would get through after all. The repo isn't back at that commit then,
   * so in a repo, the new commit may only come right after that one.
   */
  save(
    userId: string,
    place: string,
    next: NextText,
  ): Promise<boolean | Proposed>;
}
