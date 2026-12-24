/** A text as it is now. */
export interface CurrentText {
  readonly text: string;
  /** Another one after each change, such as the commit that it's from. */
  readonly version: string;
}

/** The whole text with a suggestion in it, once the owner said yes. */
export interface NextText {
  readonly text: string;
  /** The version that it was made from. Undefined for a new text. */
  readonly version: string | undefined;
  /** Who suggested it, and why. Both in the agent's own words. */
  readonly by: string;
  readonly why: string;
}

/** Where some texts live, such as in a repo. Whoever has them says how to read and save one. */
export interface Home {
  /** Its name in `decision-kinds.ts`. Never changes. */
  readonly kind: string;
  /** What the owner calls a text, such as "Backups". Nothing that an agent wrote. */
  nameOf(place: string): string;
  /**
   * Undefined only when there surely is none. Throws when it can't tell, and a
   * `ToolError` for a place where no text may be.
   */
  read(userId: string, place: string): Promise<CurrentText | undefined>;
  /**
   * Saves it only if the text is still at that version, or if there's still
   * none. Otherwise it saves nothing and returns false. Throws `NotAgain` when
   * it's no use to try another time.
   */
  save(userId: string, place: string, next: NextText): Promise<boolean>;
}
