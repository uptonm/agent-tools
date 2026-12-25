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
  /** Whether that's exactly what the owner approved last. False for anything else in it, whoever wrote that. Without a text, it's whether they've approved none there. */
  readonly isApproved: boolean;
}

/** The change that the owner said yes to, or that they let its agent make. */
export interface Approved {
  /** Whether a text has it, in the section where the owner saw it. */
  readonly isIn: (text: string) => boolean;
  /** Any version of the text with this change in it. Undefined when it doesn't fit there. */
  readonly addTo: (text: string | undefined) => string | undefined;
}

/** The whole text with a suggestion in it, once the owner said yes. */
export interface NextText {
  /**
   * The suggestion's own ID. The home keeps it with this change, such as in the
   * commit, so that `find` finds it. An agent knows its ID too, and can write
   * it anywhere, so it never counts alone.
   */
  readonly id: string;
  /** Undefined takes the whole text away. That's only for one that an agent added on Allow, once the owner puts it back. */
  readonly text: string | undefined;
  /** What `read` returned with the text that it's made from. */
  readonly version: string;
  readonly change: Approved;
  /** Whether `find` says that it's in a pull request. Then it doesn't get in any other way. */
  readonly isProposed: boolean;
  /** Set when this takes the suggestion out again, because the owner puts back what was there. `find` never looks for it. */
  readonly isUndo?: true;
}

/** A suggestion that may be saved already. */
export interface MaybeSaved {
  readonly id: string;
  /**
   * When the owner said yes, so nothing older has to be looked through. That's
   * by our own clock. The one where the texts are may be behind it, so look
   * back some minutes more.
   */
  readonly since: Date;
  readonly change: Approved;
  /** What `read` has just returned, when somebody relies on it. */
  readonly version?: string;
}

/** What has become of a suggestion since the owner said yes. */
export type Found =
  | { readonly state: "nowhere" | "saved" }
  | {
      /**
       * Where somebody else takes it over: it still waits there, or it was
       * taken over without what the owner approved, or it was turned down.
       */
      readonly state: "proposed" | "reworded" | "closed";
      readonly link: string;
    };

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
   * What has become of this suggestion there. It's `saved` only when the text
   * really had the change at that moment, whatever became of it since: what
   * somebody wrote next to a text proves nothing. With a `version`, the home
   * knows at least of every save up to that one. Throws when it can't tell, and
   * then nothing is saved.
   */
  find(userId: string, place: string, suggestion: MaybeSaved): Promise<Found>;
  /**
   * The change is in the text, whichever way it got there, so it's a part of
   * what the owner has approved there. It's only noted as saved after this.
   * Called again, it does nothing more, so `save` may do it too.
   */
  noteApproved(userId: string, place: string, change: Approved): Promise<void>;
  /** The owner wants no text there, whether it's gone already or not. Called again, it does nothing more. */
  noteNone(userId: string, place: string): Promise<void>;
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
