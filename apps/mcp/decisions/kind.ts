import type { Notice } from "../notify/notify";

/**
 * What waits for the owner and isn't a tool call, such as a suggested change to
 * a spec. Each kind of it has one entry in `decision-kinds.ts`.
 */

/** One decision, for the kind that it belongs to. */
export interface Asked {
  readonly userId: string;
  /** The decision's own ID. Its page is `/approvals/<id>`. */
  readonly id: string;
  /** What it's about, by the ID that its module gave it. */
  readonly about: string;
  /** `Shown.version` of what the owner answered. Left out until they did, and when it had none. */
  readonly version?: string;
}

/** The agent that asks. It named itself. */
export interface Asker {
  readonly name: string;
  readonly returnsTo: string;
}

/** One of the answers that a decision offers, such as one of two suggestions for a paragraph. */
export interface Choice {
  readonly value: string;
  /** In Agent Tools' own words. Without one, it's shown by who suggests it. */
  readonly label?: string;
  readonly from?: Asker;
  /** Why, in the agent's words. */
  readonly words?: string;
}

/** What the owner is shown, as things are now. An answer only counts for exactly this. */
export interface Shown<Details = unknown> {
  /** In Agent Tools' own words, such as "Change Backups". Nothing here is an agent's. */
  readonly title: string;
  /** Which agent asks. Left out when none does. */
  readonly from?: Asker;
  /** One line for the list, in Agent Tools' own words: where it belongs, such as "Gate in New design". Without one, the list has the agent's words. */
  readonly line?: string;
  /** Why, in the agent's words. The page marks them as somebody else's. */
  readonly words?: string;
  /** Instead of a yes, one of these. */
  readonly choices?: readonly Choice[];
  /**
   * Says exactly what this is, for a kind that has to know it once the owner
   * answered: such as the IDs of the suggestions that they were shown. More of
   * them can come before the answer is carried out.
   */
  readonly version?: string;
  /** What only this kind has, such as the text that goes and the one that comes. Plain JSON. Its view, next to the Approvals page, shows it. */
  readonly details?: Details;
}

/**
 * What a kind of decision looks like, and what each answer does.
 *
 * An answer is saved first and then carried out: at once, and up to four times
 * more in the next 17 hours if that fails. It's also repeated when it had
 * worked and the server stopped before it could note that. So `yes`, `choose`
 * and `no` each have to notice that it's done already, and then return.
 *
 * Any error counts as "try again later". `NotAgain` says that it won't help.
 *
 * Each of them may `ask` for the next decision, also about the same thing.
 */
export interface DecisionKind<Details = unknown> {
  /** Undefined only once there's nothing left to decide, such as when the text has changed since. Then it's gone from Approvals, and no answer counts. After an error it stays, and says what's wrong. */
  show(asked: Asked): Promise<Shown<Details> | undefined>;
  /** Left out when the owner can't just say yes. */
  yes?(asked: Asked): Promise<void>;
  /** For `Shown.choices`. The choice was one of them when the owner answered. */
  choose?(asked: Asked, choice: string): Promise<void>;
  /** With the owner's own sentence, if they wrote one. Left out when they can't say no. */
  no?(asked: Asked, why: string | undefined): Promise<void>;
  /** When an answer can't be carried out and the owner drops it. Whatever still waits for it is free again. It can be repeated too. */
  dropped?(asked: Asked): Promise<void>;
  /** When its time is over and nobody answered. It's not a yes, so it may never do what only the owner decides. */
  late?(asked: Asked): Promise<void>;
}

/** Why it can't be carried out, however often it's tried. The owner reads the message. */
export class NotAgain extends Error {}

/** What a module says when it puts something in front of the owner. */
export interface NewDecision {
  /** Its entry in `decision-kinds.ts`. */
  readonly kind: string;
  /** The module's own ID for it. While one waits, asking about the same again changes nothing. */
  readonly about: string;
  /** For the notification. `Notice` says what each part is, such as `from` for the agent's name. The title starts with what it is: "Suggestion: Backups". */
  readonly notice: Pick<Notice, "title" | "from" | "text">;
  /** When its time is over. Without one, it waits for as long as it takes. */
  readonly endsAt?: Date;
}
