import type { AgentIdentity } from "../db/agent-profiles";
import type { AskedBy } from "../db/schema/decisions";
import type { Notice } from "../notify/notify";

/**
 * What waits for the owner and isn't a tool call, such as a suggested change to
 * a spec. Each kind of it has one entry in `decision-kinds.ts`.
 */

/** As many characters as the owner's sentence has room for. */
export const LONGEST_SENTENCE = 2_000;

/** One decision, for the kind that it belongs to. */
export interface Asked {
  readonly userId: string;
  /** The decision's own ID. Its page is `/approvals/<id>`. While this one is carried out, a new one about the same thing can wait. */
  readonly id: string;
  /** What it's about, by the ID that its module gave it. */
  readonly about: string;
  /** Encrypted request context, or the shown snapshot once an answer is saved. */
  readonly context?: unknown;
  /** `Shown.version` of what the owner answered. Left out until they did, and when nobody answered. */
  readonly version?: string;
  /** What they answered. Left out until they did, when nobody answered, and once they dropped it. */
  readonly said?: Answered;
}

/** The agent that asks. It named itself. */
export interface Asker extends AgentIdentity {
  readonly agentId?: string;
}

/** One of the answers that a decision offers, such as one of two suggestions for a paragraph. */
export type Choice = {
  /**
   * Stands for this one alone for as long as the decision is there, such as the
   * ID of a suggestion. With `stillCounts`, it's read together with an older
   * version. So it's no position, and no name that an agent gave. Never empty:
   * that's what the page sends when nothing is picked.
   */
  readonly value: string;
  /** Why, in the agent's words. Where an answer only tells the agent something, the answer itself. */
  readonly words?: string;
} & (
  | {
      /** In Agent Tools' own words. Without one, it's shown by who suggests it. */
      readonly label: string;
      readonly from?: Asker;
    }
  | { readonly label?: undefined; readonly from: Asker }
);

/** What the owner answers. A `choice` is the `value` of one of `Shown.choices`. */
export type Answered =
  | { readonly answer: "yes" | "no" }
  | { readonly answer: "choice"; readonly choice: string };

/**
 * How an answer ended, when "it worked" doesn't say enough, such as when a
 * change waits in a pull request. It's from that moment and stays for as long
 * as the decision is listed, so the page doesn't notice when that's merged.
 */
export interface Ending {
  /**
   * In Agent Tools' own words, with no word of an agent or a service in them,
   * not even a name: "It went into a pull request, for you to merge". It has
   * 200 characters at most, and the page puts the full stop.
   */
  readonly line: string;
  /** Where to see it: a pull request or a commit on GitHub, with nothing after its number or its whole ID. Any other link is left out, and the line stays. `ending.ts` has the list. */
  readonly link?: string | undefined;
}

/**
 * What the owner is shown, as things are now. An answer only counts for
 * exactly this, unless `stillCounts` says otherwise. So as long as nothing
 * changed, `show` returns exactly the same each time, in the same order. With
 * "2 hours ago" in it, no answer would ever count.
 */
export interface Shown<Details = unknown> {
  /** This snapshot requires the owner to answer in person. */
  readonly ownerOnly?: boolean;
  readonly blocksYes?: boolean;
  readonly replacementVersion?: string | undefined;
  /** In Agent Tools' own words, such as "Change Backups". An agent's words don't belong here. If it's the name of something that an agent made, its view says so in `theirs`. */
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
   * Says exactly what this is. Another one means that it's something else now:
   * its kind gets it back with the answer and has to compare it, and the page
   * no longer shows this as what they answered. The same for as long as nothing
   * changes that an answer depends on.
   *
   * After an answer, the page trusts this alone: whatever `show` returns with
   * the same version stands there as what the owner answered. With
   * `stillCounts`, nothing else says what they saw either. So each part of it
   * has to change when anything changes that's shown for that part: its text,
   * its reason, or who it's from. The ID of a suggestion is enough only if
   * nothing under that ID ever changes.
   *
   * It's well-formed text, because half an emoji doesn't come back as it was.
   * And it's never empty, because then an answer to an older one can't count.
   */
  readonly version: string;
  /** What only this kind has, such as the text that goes and the one that comes. Plain JSON. Its view, next to the Approvals page, shows it. */
  readonly details?: Details;
}

/** One decision in a line, for an agent that the owner lets read Approvals. */
export interface Told {
  /** What the owner would decide. Others' words in it are in quotes, with `quoted`. */
  readonly summary: string;
  /** Who asks, when that's no agent of the owner's and `NewDecision.askedBy` doesn't say it: "A worker on Opus". In Agent Tools' own words. */
  readonly by?: string;
}

/**
 * What a kind of decision looks like, and what each answer does.
 *
 * An answer is saved first and then carried out: at once, and up to four times
 * more in the next 17 hours if that fails. Any error counts as "try again
 * later". `NotNow` says why in Agent Tools' own words, and a `ToolError` in
 * somebody else's. `NotAgain` says that it won't help. Each of them may `ask`
 * for the next decision, also about the same thing.
 *
 * Only the kind can take care of these, each time that it carries something out:
 *
 * 1. It can be done already. It's repeated when it had worked and the server
 *    stopped before it could note that. Then do nothing, and return the same
 *    `Ending` as the first time, if there was one. An earlier try can also have
 *    done a part, such as refused one of two. Then do the rest. What this
 *    answer did itself counts as still the same.
 * 2. Otherwise, what the owner answered can be different by now. It can change
 *    between `show` and the moment when the answer is saved, and before each
 *    try. So `yes`, `choose` and `no` compare `asked.version` with what's there,
 *    and throw `NotAgain` when it isn't the same. A kind with `stillCounts`
 *    compares what was answered, the same way as `stillCounts` does, and not
 *    the whole version: another part can have come, changed or gone since, and
 *    that's no reason to stop. But nobody has answered a new one, so a `no` only
 *    refuses what's in the version and still waits.
 * 3. Two can run at the same time. A try is given up after 30 seconds, and what
 *    it started goes on, next to the following one. So look and change in one
 *    step, such as a commit onto the version that was looked at.
 * 4. It can be an old question, while a new one about the same thing waits.
 *    That's mostly so for `late`. `asked.id` says which one is meant, so leave
 *    the new one alone.
 *
 * Throw `NotAgain` only when a new try can't help, whatever the owner puts
 * right. When `show` has nothing left by then, Try again is gone for good. That
 * can be the kind's own doing: its first step takes the suggestion, and the
 * second one isn't allowed yet. Then throw `NotNow` or a `ToolError` instead.
 */
export interface DecisionKind<Details = unknown> {
  /** For a request with authors that aren't all recorded on the decision row. */
  askedByAgent?(asked: Asked, agentId: string): Promise<boolean>;
  /** A delegated answer is never offered or accepted. */
  readonly ownerOnly?: boolean;
  /** Keep what the owner saw and wrote when the answer is carried out. */
  readonly keepHistory?: boolean;
  /**
   * Undefined only once there's nothing left to decide, such as when the text
   * has changed since. Then it's gone from Approvals, and no answer counts.
   * After an error it stays, and says what's wrong. It has 5 seconds.
   *
   * One part that can't be shown, such as one agent's suggestion, is left out,
   * and never makes all of it fail. Otherwise one agent could stop every
   * answer. Only when that leaves nothing, it's an error.
   *
   * After a choice, it returns only what `asked.said` chose, so that the page
   * says what it was. That has `asked.version` for as long as it's still what
   * the owner saw.
   *
   * With `onlyLooks`, it's for an agent that reads Approvals. Then it saves
   * nothing: what it would end is only left out.
   */
  show(
    asked: Asked,
    how?: { readonly onlyLooks: boolean },
  ): Promise<Shown<Details> | undefined>;
  /** For a kind whose title and words don't say enough in a list. It only puts what `show` returned into words. */
  told?(shown: Shown<Details>): Told;
  /**
   * Whether an answer still counts, although `show` returns another version by
   * now, such as with one more choice. Without this, an agent that keeps
   * changing its part would stop the owner from answering another agent's.
   *
   * A yes or a choice counts only when what it takes is still there, exactly as
   * they saw it. A no counts while at least one of what they saw still waits,
   * and refuses only those. Otherwise that agent could stop every no.
   *
   * `asked.version` is what they saw, and is saved with the answer. It comes
   * back from the page, and so does the answer. Nobody has checked either, and
   * they can be anything. So this checks both:
   *
   * - An ID in the version counts only if it belongs to this user and this
   *   decision, and still waits.
   * - That version offered this answer: a yes only if there was nothing to
   *   choose from, and a choice only if it's in there. The buttons that it has
   *   now don't matter.
   *
   * It only looks, and changes nothing. It's asked at a press, and each time
   * that Approvals opens while a stuck one has changed, or while `show` has
   * nothing left of one that failed with `NotAgain`. It has 5 seconds. After an
   * error nobody knows, so nothing is saved, and the owner can come back.
   *
   * This only decides whether the answer is saved, and later whether the owner
   * can have a stuck one tried again. `yes`, `choose` and `no` compare the same
   * thing once more before they change anything.
   *
   * Without this, the answer is always no: nothing counts for another version,
   * and in those two cases a stuck one can only be dropped. When nothing is left
   * after any other error, the owner can still have it tried again, and this
   * isn't asked. The answer may have worked, and then that ends it as done.
   */
  stillCounts?(asked: Asked, said: Answered): Promise<boolean>;
  /** Left out when the owner can't just say yes. */
  yes?(asked: Asked): Promise<Ending | undefined>;
  /** For `Shown.choices`. The choice was one of them when the owner answered, or `stillCounts` said that it counts. */
  choose?(asked: Asked, choice: string): Promise<Ending | undefined>;
  /** With the owner's own sentence, if they wrote one: `LONGEST_SENTENCE` at most. Left out when they can't say no. */
  no?(asked: Asked, why: string | undefined): Promise<Ending | undefined>;
  /** How a delegated answer uses `no`: to send a reply, or to decline with an optional reason. */
  readonly noWords?: "answer" | "reason";
  /**
   * When an answer got stuck and the owner drops it. Whatever still waits for
   * it is free again. It's tried as often as an answer, and after that it's
   * dropped without this. It can come after the answer worked, if nobody could
   * note that, or while a try still runs.
   */
  dropped?(asked: Asked): Promise<void>;
  /** When its time is over and nobody answered. It's not a yes, so it may never do what only the owner decides. */
  late?(asked: Asked): Promise<void>;
}

/** The item was replaced before its answer could be carried out. */
export class NoLongerWaiting extends Error {}

/**
 * Why it can't be carried out, however often it's tried, and whatever the owner
 * puts right. They read the message. Try again is only there for as long as
 * `show` has something, or when `stillCounts` says so.
 */
export class NotAgain extends Error {
  /**
   * `ours` for Agent Tools' own words, with no word of an agent or a service in
   * them, not even a name. `theirs` for anything else: the page puts it in a box.
   */
  constructor(
    message: string,
    readonly whose: "ours" | "theirs",
  ) {
    super(message);
  }
}

/**
 * Why it didn't work this time, such as "Others are changing this text right
 * now." It's tried again later, as after any other error. The owner reads the
 * message as Agent Tools' own, so there's no word of an agent or a service in
 * it, not even a name. For those there's `ToolError`: the page puts it in a box.
 */
export class NotNow extends Error {}

/** What a module says when it puts something in front of the owner. */
export interface NewDecision {
  /** Its entry in `decision-kinds.ts`. Anybody who reads the table can read this and `about`, so nothing private is in them. */
  readonly kind: string;
  /** Request details stored encrypted and omitted from notifications. */
  readonly context?: unknown;
  /** The module's own ID for it, and not a name or a path. While one waits, asking about the same again changes nothing. */
  readonly about: string;
  /**
   * For the notification. `Notice` says what each part is, such as `from` for
   * the agent's name. The title starts with what it is: "Approval: Backups".
   * It also stands on the page when that can't show the decision, or when it's
   * over, and has no word of an agent in it.
   *
   * All of it is on the lock screen, where anybody can read it. That's fine for
   * the name of a spec. A kind whose names can be private, such as those of
   * notes or rules, leaves the name out: "Approval: a note". `Shown.title`
   * can have it, because only the page shows that.
   */
  readonly notice: Omit<Notice, "path" | "endsAt" | "reason"> &
    Partial<Pick<Notice, "reason">>;
  /**
   * What an agent called it, such as the name of a new text. On the page, it
   * stands after that title in quotes. It isn't in this notification, but it's
   * in the one that says that an answer didn't finish. So a kind whose names
   * can be private leaves this out too.
   */
  readonly named?: string;
  /** When its time is over. Without one, it waits for as long as it takes. */
  readonly endsAt?: Date;
  /** Who asked for it, for a kind whose `Shown` doesn't say so. The first one stays when others ask for the same while it waits. */
  readonly askedBy?: AskedBy | undefined;
}
