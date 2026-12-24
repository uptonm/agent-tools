/** What's in a place now. */
export interface CurrentText {
  /** Undefined only when there surely is no text. */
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
  /** When it was made, so nothing older has to be looked through. */
  readonly since: Date;
  /** What `read` has just returned, when somebody relies on it. */
  readonly version?: string;
}

/** Where some texts live, such as in a repo. Whoever has them says how to read and save one. */
export interface Home {
  /** Its name in `decision-kinds.ts`. Never changes. */
  readonly kind: string;
  /** What the owner calls one of its texts, such as "spec". */
  readonly noun: string;
  /**
   * What the owner calls this text, such as "Backups". While there's none, it's
   * made from what an agent picked, and is only shown as the agent's words.
   */
  nameOf(userId: string, place: string): Promise<string>;
  /** Throws when it can't tell, and a `ToolError` for a place where no text may be. */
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
   */
  save(userId: string, place: string, next: NextText): Promise<boolean>;
}
