/** A text as it is now. */
export interface CurrentText {
  readonly text: string;
  /** Another one after each change, such as the commit that it's from. */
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
  /** The version that it was made from. Undefined for a new text. */
  readonly version: string | undefined;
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
  /**
   * Undefined only when there surely is none. Throws when it can't tell, and a
   * `ToolError` for a place where no text may be.
   */
  read(userId: string, place: string): Promise<CurrentText | undefined>;
  /**
   * Whether the suggestion with this ID was ever saved there, whatever became
   * of the text since. It was made at `since`, so nothing older has to be
   * looked through. The home knows at least of every save that `read` has
   * shown. Throws when it can't tell, and then nothing is saved.
   */
  isSaved(
    userId: string,
    place: string,
    id: string,
    since: Date,
  ): Promise<boolean>;
  /**
   * Saves it only if the text is still at that version, or if there's still
   * none. Otherwise it saves nothing and returns false. Throws `NotAgain` when
   * it surely isn't saved, and it's no use to try another time.
   */
  save(userId: string, place: string, next: NextText): Promise<boolean>;
}
