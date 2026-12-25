import { randomUUID } from "node:crypto";
import { type Setting, ToolError } from "@agent-tools/internal";
import {
  addSuggestion,
  endOutdated,
  endUnreadableIn,
  endUnreadableOf,
  fetchOutcome,
  findOwnOpen,
  joinRequest,
  listRequest,
  listUnsettled,
  moveWaiting,
  type NewSuggestion,
  noteDenied,
  noteDropped,
  noteEnded,
  noteFailed,
  noteOutdated,
  noteProposed,
  noteSaved,
  noteSaving,
  noteTooLate,
  type OneRequest,
  OPEN,
  type OpenSuggestion,
  readNameOf,
  readResult,
  type SavedChange,
  type Suggester,
  takeLook,
} from "../db/suggestions";
import { ask } from "../decisions/ask";
import {
  type Answered,
  type Asked,
  type DecisionKind,
  type Ending,
  NotAgain,
  NotNow,
  type Shown,
} from "../decisions/kind";
import { note } from "../server/note";
import {
  addChange,
  applyChange,
  type Change,
  canBeShown,
  checkChange,
  checkResult,
  isChangeIn,
  onlyLeavesOut,
  placeOf,
  type Reading,
  readingOf,
} from "./change";
import {
  type Approved,
  endingOf,
  type Found,
  type Home,
  type Proposed,
} from "./home";
import { lineFor, type Rules } from "./in-line";
import { withdrawEmpty } from "./withdraw";

/** What the page shows. The owner's answer counts for exactly this. */
export interface SuggestionDetails {
  /** What the text is called, when the owner hasn't approved that name: such as a new one's. The page shows it as an agent's words. */
  readonly theirName?: string;
  /** The whole text as it is now, or only the paragraph once the owner answered. Empty when there's none yet. */
  readonly before: string;
  /** More than one when agents want something else for the same paragraph. */
  readonly suggestions: readonly {
    /** The choice that stands for it, when there are several. */
    readonly id: string;
    /** The same with this suggestion. */
    readonly after: string;
  }[];
}

/** What came of a suggestion, for whoever made it. */
const OUTCOMES = {
  waiting:
    "The owner hasn't decided yet. They can take as long as they like, so check again later, and don't suggest it again.",
  "in line":
    "The owner lets you change this without asking, but it isn't in the text yet. It stands in line and is saved by itself, so check again later, and don't suggest it again.",
  // Also once all tries have failed, until the owner has another go or drops it.
  saving:
    "The owner said yes. As far as Agent Tools knows, it isn't in the text yet, so check again later.",
  saved: "The owner said yes, and it's in the text.",
  proposed:
    "The owner said yes, and it waits in a pull request, because it couldn't be saved right away. It's in the text once that's merged. Don't suggest it again.",
  reworded:
    "The owner said yes, and its pull request was merged with other words. Read the text to see what it says now.",
  closed:
    "The owner said yes, but its pull request was closed and not merged, so it isn't in the text. Don't suggest it again unless they ask for it.",
  failed:
    "The owner said yes, but it couldn't be saved. They know that, and can try again.",
  dropped:
    "The owner said yes, but it couldn't be saved, and then they dropped it. The last try may still have worked, so read the text to be sure.",
  denied: "The owner said no.",
  outdated:
    "The text has changed since, so this no longer fits. Read it again, and suggest it again if it's still needed.",
  replaced: "You suggested something else for the same paragraph since.",
  cancelled: "It ended when the owner disconnected you.",
  gone: "Nothing can be saved there any more, so it ended. The owner disconnected the place where the text is, or it's gone.",
  undone:
    "It was in the text, and the owner put back what was there before. Don't suggest it again unless they ask for it.",
} as const;

/** The same for one that nobody was asked about. */
const ON_ALLOW: Partial<Record<keyof typeof OUTCOMES, string>> = {
  saved: "It's in the text.",
  proposed:
    "It waits in a pull request for the owner to merge it, because it couldn't be saved right away. It's in the text once that's merged. Don't suggest it again.",
  reworded:
    "Its pull request was merged with other words. Read the text to see what it says now.",
  closed:
    "Its pull request was closed and not merged, so it isn't in the text. Don't suggest it again unless the owner asks for it.",
};

/** Why the owner has to decide, though the agent may change approved texts without asking. */
const WAITS_ANYWAY = {
  isMarked:
    "You may change this without asking, but somebody else has changed or deleted it, and the owner hasn't accepted that yet. So your change waits for them.",
  isRefused:
    "The owner has said no to exactly this change before, or put it back, so it waits for them.",
} as const;

export interface Outcome {
  readonly id: string;
  readonly status: keyof typeof OUTCOMES;
  readonly message: string;
  /** What the owner wrote with a no. */
  readonly answer?: string;
  /** Of the pull request, when it's in one. */
  readonly link?: string;
}

type Saved = Pick<OpenSuggestion, "id" | "status">;
type Result = NonNullable<Awaited<ReturnType<typeof readResult>>>;
type IsSameSpot = (other: OpenSuggestion) => boolean;

/** Who calls, as a part's tools know it. */
export type Who = { readonly userId: string } & Suggester;

/** When others save or suggest something for the same text at the same moment. */
const TRIES = 4;
/** For all that concerns one text that has changed. */
const PATIENCE_MS = 10_000;

/** Somebody else, or another run of the same, was faster. */
class Crossed extends Error {}

const HAS_CHANGED =
  "The text has changed since, so this no longer fits. Nothing was saved.";

const NOT_THERE = "There was no such suggestion. Nothing was saved.";

const NOBODY_HEARD =
  "What you said no to was gone by then, so no agent got your answer.";

const UNREADABLE =
  "Agent Tools can't read this suggestion any more, so it can't save it.";

/** Why the one that the owner said yes to was over before anybody could save it. */
const ENDED_BEFORE: Partial<Record<Result["status"], string>> = {
  replaced: "The agent has suggested something else since. Nothing was saved.",
  cancelled:
    "You disconnected the agent that suggested this. Nothing was saved.",
  gone: "Nothing can be saved there any more. Nothing was saved.",
};

/** As Postgres takes them. An agent can send anything. */
const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** On the page, for one that no agent made. */
const FROM_CLI = "From the CLI";

/** Nobody has decided about it, because nobody has to: it waits for its turn. */
const isInLine = ({ isAllowed, status }: OpenSuggestion) =>
  isAllowed && (status === "saving" || status === "failed");

function outcomeOf(
  id: string,
  { status: found, isAllowed, answer, link }: Result,
): Outcome {
  const isInLine = isAllowed && (found === "saving" || found === "failed");
  const status = isInLine ? "in line" : found;
  return {
    id,
    status,
    message: (isAllowed && ON_ALLOW[status]) || OUTCOMES[status],
    ...(answer && { answer }),
    ...(link && { link }),
  };
}

/** The ID of a request is what its decision is about. */
const requestOf = ({ userId, about }: Asked, kind: string): OneRequest => ({
  ...{ userId, kind, request: about },
});

/** Of these, what still fits the text, where it goes, and the whole text with it. */
const fitting = (reading: Reading, suggestions: readonly OpenSuggestion[]) =>
  suggestions.flatMap((suggestion) => {
    const { change } = suggestion;
    const place = placeOf(reading, change);
    if (!place) return [];
    return [{ suggestion, place, after: applyChange(reading, place, change) }];
  });

/** Whether another one is about the same paragraph of this text as a change. */
function isSameSpotIn(
  text: string | undefined,
  change: SavedChange,
): IsSameSpot {
  const reading = readingOf(text);
  const start = placeOf(reading, change)?.start;
  return (other) =>
    start !== undefined && placeOf(reading, other.change)?.start === start;
}

const approvedOf = (change: SavedChange): Approved => ({
  isIn: (text) => isChangeIn(text, change),
  addTo: (text) => addChange(text, change),
});

const idsOf = (suggestions: readonly OpenSuggestion[]) =>
  suggestions.map(({ id }) => id);

/** The suggestions that the owner saw when they answered. None when this isn't what `show` returns, because it comes from a page. */
function seen({ version = "" }: Asked): string[] {
  const ids = version.split(" ");
  return ids.every((id) => ID.test(id)) ? ids : [];
}

/** Those of them that an answer is for. None when what they saw didn't offer it. */
function idsFor(asked: Asked, said: Answered): string[] {
  const ids = seen(asked);
  if (said.answer === "choice") return ids.filter((id) => id === said.choice);
  return said.answer === "yes" && ids.length > 1 ? [] : ids;
}

/**
 * Suggested changes to the texts of one home. `suggest` and `outcome` are for
 * its tools, and `putBack` for its page. `textsChanged` and `tellClock` are for
 * itself, `decision` is its entry in `decision-kinds.ts`, and `job` the one in
 * `jobs.ts`.
 */
export function suggestionsFor(home: Home, rules: Rules) {
  const { kind } = home;

  /** For a title, which never has an agent's words in it. What isn't approved is in `theirs`. */
  async function nameOf(userId: string, place: string, isNew: boolean) {
    const { name, isApproved, within } = await home.nameOf(userId, place);
    const known = isApproved && !isNew ? name : undefined;
    const about = known ?? `${isNew ? "new" : "a"} ${home.noun}`;
    return {
      ours: within ? `${about} in ${within}` : about,
      ...(known === undefined && { theirs: name }),
    };
  }

  /** Puts something in front of the owner. It has no end, because waiting does no harm. */
  async function askAbout(
    request: string,
    { userId, by, place, change }: NewSuggestion,
    save: NonNullable<Parameters<typeof ask>[2]>,
  ): Promise<void> {
    const isNew = change.before === undefined;
    const [{ ours, theirs }, from] = await Promise.all([
      nameOf(userId, place, isNew),
      readNameOf(userId, by),
    ]);
    const text = isNew ? "suggests a new one." : "suggests a change.";
    const notice = {
      title: `Suggestion: ${ours}`,
      ...(from === undefined ? { text: `The CLI ${text}` } : { from, text }),
    };
    await ask(userId, { kind, about: request, notice, named: theirs }, save);
  }

  /** The first one for its paragraph: saved together with the decision about it, or not at all. */
  async function startRequest(
    suggestion: NewSuggestion,
    isSameSpot: IsSameSpot,
  ): Promise<Saved> {
    const request = randomUUID();
    const saved: Saved[] = [];
    await askAbout(request, suggestion, async (transaction) => {
      const added = await addSuggestion(
        transaction,
        suggestion,
        isSameSpot,
        request,
      );
      if (!added?.isNew) throw new Crossed();
      saved.push(added);
    });
    const [one] = saved;
    if (!one) throw new Error("A suggestion wasn't saved with its decision.");
    return one;
  }

  /** A second one for the same paragraph joins the first, and then the owner picks one. The same one again changes nothing. */
  async function askOwner(
    suggestion: NewSuggestion,
    isSameSpot: IsSameSpot,
  ): Promise<string> {
    for (let left = TRIES; left > 0; left--) {
      const joined = await joinRequest(suggestion, isSameSpot);
      if (joined) return joined.id;
      try {
        return (await startRequest(suggestion, isSameSpot)).id;
      } catch (error) {
        if (!(error instanceof Crossed)) throw error;
      }
    }
    throw new ToolError(
      "rate_limited",
      "Others are suggesting changes to this text right now. Try again in a minute. Nothing was suggested.",
    );
  }

  /**
   * Suggests a change to a text. On Ask, the owner decides about it. On Allow,
   * it counts as approved by them, and it's saved at once or in its turn. But
   * that's only for a text that has exactly what they approved: otherwise this
   * would say yes to somebody else's words too. So everything else waits for
   * them, also on Allow, and what comes back says so. For a new text, that's
   * where there's none and they approved none.
   */
  async function suggest(
    { userId, ...by }: Who,
    place: string,
    change: Change,
    setting: Exclude<Setting, "off">,
  ): Promise<Outcome> {
    const { text, isApproved } = await home.read(userId, place);
    const reading = readingOf(text);
    const checked = checkChange(reading, place, change);
    const spot = placeOf(reading, checked);
    if (!spot) throw new Error("A change that was just found doesn't fit.");
    checkResult(reading, applyChange(reading, spot, checked));

    const suggestion = { userId, by, kind, place, change: checked };
    // Or they'd count for this agent's limit forever.
    await withdrawEmpty(await endUnreadableOf(by));
    const isSameSpot = isSameSpotIn(text, checked);
    let why: string | undefined;
    if (setting === "allow") {
      if (!isApproved) why = WAITS_ANYWAY.isMarked;
      else {
        const id = await line.add(suggestion, text);
        if (id !== undefined) return hear(by, id);
        why = WAITS_ANYWAY.isRefused;
      }
    }
    const heard = await hear(by, await askOwner(suggestion, isSameSpot));
    if (!why || heard.status !== "waiting") return heard;
    return { ...heard, message: `${why} ${heard.message}` };
  }

  /** As the database has it now. Notes that they heard it, once it's over. */
  async function hear(by: Suggester, id: string): Promise<Outcome> {
    const found = ID.test(id) && (await fetchOutcome(kind, by, id));
    if (!found) {
      throw new ToolError("not_found", "You have no such suggestion.");
    }
    return outcomeOf(id, found);
  }

  /**
   * It's in the text. In this order, because only what isn't noted as saved is
   * looked for again. When this fails, whoever looks next finds it there and
   * notes both.
   */
  async function noteInText(chosen: OpenSuggestion): Promise<void> {
    const { userId, place, change } = chosen;
    await home.noteApproved(userId, place, approvedOf(change));
    await noteSaved(chosen);
  }

  /** Finds out what has become of one that the owner said yes to, at least up to a version that `read` has just returned, and notes it once it's over. */
  async function findOut(
    chosen: OpenSuggestion,
    version?: string,
  ): Promise<Found> {
    const { userId, place, id, createdAt, approvedAt } = chosen;
    const change = approvedOf(chosen.change);
    const since = approvedAt ?? createdAt;
    const maybe = { id, since, change, version };
    const found = await home.find(userId, place, maybe);
    if (found.state === "saved") {
      await noteInText(chosen);
    } else if (found.state === "proposed" && chosen.status === "closed") {
      // Somebody has opened it again, so it can take as long as it likes.
      await noteProposed(chosen, found.link);
    } else if (found.state === "reworded" || found.state === "closed") {
      await noteEnded(chosen, found.state, found.link);
    }
    return found;
  }

  /** Notes what has become of an open one since somebody last looked. */
  async function lookAfter(own: OpenSuggestion): Promise<void> {
    if (own.status !== "waiting") {
      // One in line that hasn't had a turn can't be anywhere yet.
      if (own.isAllowed && own.tries === 0) return;
      // The last try may have worked, though its answer got lost.
      if (await takeLook(own)) await findOut(own);
      return;
    }
    const current = await home.read(own.userId, own.place);
    if (!placeOf(readingOf(current.text), own.change)) {
      await withdrawEmpty(await endOutdated([own]));
    }
  }

  /** What came of an agent's or a machine's own suggestion. */
  async function outcome(by: Suggester, id: string): Promise<Outcome> {
    const own = ID.test(id) && (await findOwnOpen(kind, by, id));
    // While the home can't be reached, what was noted last is still true. The
    // owner reads what's wrong with it.
    if (own) await lookAfter(own).catch(() => {});
    else await withdrawEmpty(await endUnreadableOf(by));
    return hear(by, id);
  }

  /**
   * For whoever has the texts, when some have changed: what no longer fits
   * leaves Approvals at once, and not only when the owner looks. What they said
   * yes to may be in there now. All that waits also leaves when a place is
   * gone, where nothing can be saved any more. What goes wrong with one text
   * doesn't stop the others.
   */
  async function textsChanged(
    userId: string,
    isChanged: (place: string) => boolean,
    isGone: (place: string) => boolean = () => false,
  ): Promise<void> {
    const all = await listUnsettled(userId, kind);
    for (const [place, own] of Map.groupBy(all, (one) => one.place)) {
      if (isGone(place)) {
        const undecided = own.filter(
          (one) => one.status === "waiting" || isInLine(one),
        );
        await withdrawEmpty(await endOutdated(undecided, "gone"));
      } else if (isChanged(place)) {
        const lookThrough = async () => {
          const { text, version } = await home.read(userId, place);
          const reading = readingOf(text);
          const isOutdated = ({ change }: OpenSuggestion) =>
            !placeOf(reading, change);
          const isNowhere = (one: OpenSuggestion) =>
            one.status === "waiting" || (isInLine(one) && one.tries === 0);
          const outdated = own.filter(isNowhere).filter(isOutdated);
          await withdrawEmpty(await endOutdated(outdated));
          for (const one of own) {
            if (isNowhere(one)) continue;
            const { state } = await findOut(one, version);
            if (state === "nowhere" && isInLine(one) && isOutdated(one)) {
              await endOutdated([one]);
            }
          }
        };
        await note("what a new text means for suggestions", lookThrough, {
          patienceMs: PATIENCE_MS,
        });
      }
    }
  }

  const listWaitingIn = async (asked: Asked) =>
    (await listRequest(requestOf(asked, kind))).filter(
      ({ status }) => status === "waiting",
    );

  /** What waits in a request and fits the text as it is now. What doesn't has ended with this. */
  async function readRequest(asked: Asked) {
    for (;;) {
      const waiting = await listWaitingIn(asked);
      const [first] = waiting;
      if (!first) {
        await endUnreadableIn(requestOf(asked, kind));
        return undefined;
      }
      const current = await home.read(asked.userId, first.place);
      const reading = readingOf(current.text);
      const fits = fitting(reading, waiting).filter(({ after }) =>
        canBeShown(reading, after),
      );
      const known = new Set(fits.map(({ suggestion }) => suggestion));
      await noteOutdated(
        waiting.filter((suggestion) => !known.has(suggestion)),
      );
      // When all have ended, another one may have joined them just before.
      if (fits.length > 0) return { reading, fits };
    }
  }

  /** What an answer is for, without what's over: the one that they said yes to, or all that they can still refuse. */
  async function listAnswered(asked: Asked, said: Answered) {
    const ids = idsFor(asked, said);
    const open = await listRequest(requestOf(asked, kind));
    return open.filter(
      ({ id, status }) =>
        ids.includes(id) && (said.answer !== "no" || status === "waiting"),
    );
  }

  /**
   * What the page has of an answer that isn't carried out yet. That's only the
   * paragraph, because the rest of the text can be another one by now, and the
   * owner hasn't seen that. It may even have the change already.
   */
  async function readAnswered(asked: Asked, said: Answered) {
    const answered = await listAnswered(asked, said);
    const [first] = answered;
    if (!first) return undefined;
    return {
      // The same for all of them: they're about one paragraph.
      before: first.change.before,
      fits: answered.map((suggestion) => ({
        suggestion,
        after: suggestion.change.after,
      })),
      // What they said yes to is the same, whatever became of the others. With
      // a no, it's all that's left of what they saw, and that can be less.
      version: said.answer === "no" ? undefined : asked.version,
    };
  }

  /** The same before anybody has answered. */
  async function readWaiting(asked: Asked) {
    const waiting = await readRequest(asked);
    return (
      waiting && {
        ...{ before: waiting.reading.text, fits: waiting.fits },
        version: undefined,
      }
    );
  }

  async function show(
    asked: Asked,
  ): Promise<Shown<SuggestionDetails> | undefined> {
    const { said } = asked;
    // They dropped what they answered, so nothing is left to decide.
    if (asked.version !== undefined && !said) return undefined;
    const found = await (said ? readAnswered(asked, said) : readWaiting(asked));
    const { before = "", fits = [], version } = found ?? {};
    const [first, ...others] = fits;
    if (!first) return undefined;

    const { place, change } = first.suggestion;
    const isNew = change.before === undefined;
    const { ours, theirs } = await nameOf(asked.userId, place, isNew);
    const choices = fits.map(({ suggestion: { id, agent, change } }) => ({
      ...{ value: id, words: change.why },
      ...(agent ? { from: agent } : { label: FROM_CLI }),
    }));
    return {
      title: isNew ? `Add a ${ours}` : `Change ${ours}`,
      version:
        version ?? idsOf(fits.map(({ suggestion }) => suggestion)).join(" "),
      details: {
        ...(theirs !== undefined && { theirName: theirs }),
        before,
        suggestions: fits.map(({ suggestion: { id }, after }) => ({
          id,
          after,
        })),
      },
      ...(others.length === 0
        ? {
            ...{ from: first.suggestion.agent, words: change.why },
            ...(!first.suggestion.agent && { line: FROM_CLI }),
          }
        : { line: `${fits.length} suggestions to pick from`, choices }),
    };
  }

  /**
   * Whether an answer still counts though there's something else to see by now,
   * such as what another agent suggests. Otherwise one agent could keep the
   * owner from answering another one. An ID is all that has to be compared: it
   * always stands for the same change to the same paragraph by the same agent,
   * for the same reason. A no counts for as long as one is left of what they
   * saw.
   *
   * It's also asked before a yes that got stuck is tried again. Then it isn't
   * asked whether that still fits, because it may be in the text already.
   */
  async function stillCounts(asked: Asked, said: Answered): Promise<boolean> {
    const answered = await listAnswered(asked, said);
    const [first] = answered;
    if (!first) return false;
    if (first.status !== "waiting") return true;
    const { text } = await home.read(asked.userId, first.place);
    const reading = readingOf(text);
    return fitting(reading, answered).some(({ after }) =>
      canBeShown(reading, after),
    );
  }

  /**
   * After an answer: what the owner hasn't seen gets a decision of its own.
   * It came between the moment they looked and now.
   */
  async function askAboutRest(asked: Asked): Promise<void> {
    const first = await readRequest(asked).then(
      (rest) => rest?.fits[0]?.suggestion,
      // While the home can't be reached. `show` looks again.
      async () => (await listWaitingIn(asked))[0],
    );
    if (!first) return;
    const request = randomUUID();
    try {
      await askAbout(request, first, async (transaction) => {
        const moved = await moveWaiting(transaction, first, request);
        // Another run of this has asked about them, and this one would be empty.
        if (moved === 0) throw new Crossed();
      });
    } catch (error) {
      if (!(error instanceof Crossed)) throw error;
    }
  }

  /**
   * Saves it once, however often it's called and wherever it stopped before.
   * Returns where it went when it isn't in the text.
   */
  async function save(chosen: OpenSuggestion): Promise<Proposed | undefined> {
    const { userId, id, place } = chosen;
    let { change } = chosen;
    for (let left = TRIES; left > 0; left--) {
      // In this order: a save that comes after the look makes another version,
      // and then the one below saves nothing.
      const { text: before, version } = await home.read(userId, place);
      const found = await findOut({ ...chosen, change }, version);
      if (found.state === "saved") return undefined;
      if (found.state === "reworded" || found.state === "closed") return found;
      const reading = readingOf(before);
      const spot = placeOf(reading, change);
      if (!spot) {
        await noteTooLate(chosen);
        throw new NotAgain(HAS_CHANGED, "ours");
      }
      if (onlyLeavesOut(change)) change = { ...change, base: before };
      // Once more, because the owner may have dropped it meanwhile.
      if (!(await noteSaving(chosen, { place, change })))
        throw new NotAgain(HAS_CHANGED, "ours");
      const saved = await home.save(userId, place, {
        ...{ id, version, change: approvedOf(change) },
        text: applyChange(reading, spot, change),
        isProposed: found.state === "proposed",
      });
      if (saved === false) continue;
      if (saved === true) {
        await noteInText({ ...chosen, change });
        return undefined;
      }
      await noteProposed(chosen, saved.link);
      return saved;
    }
    throw new NotNow("Others are changing this text right now.");
  }

  /** Returns how it ended when it isn't in the text, and the same each time. */
  async function approve(
    asked: Asked,
    id: string,
  ): Promise<Ending | undefined> {
    const request = requestOf(asked, kind);
    try {
      const chosen = (await listRequest(request)).find((one) => one.id === id);
      if (!chosen) {
        const { status } = (await readResult(request, id)) ?? {};
        const isOpen = status !== undefined && OPEN.includes(status);
        throw new NotAgain(isOpen ? UNREADABLE : HAS_CHANGED, "ours");
      }
      // From here on, only this and the owner can end it.
      const approvedAt = await noteSaving(chosen);
      if (!approvedAt) throw new NotAgain(HAS_CHANGED, "ours");
      const proposed = await save({ ...chosen, approvedAt });
      // The text is as it was, so the owner still decides about the others.
      if (!proposed) return undefined;
      await askAboutRest(asked);
      return endingOf(proposed);
    } catch (error) {
      if (!(error instanceof NotAgain)) throw error;
      const { status, link } = (await readResult(request, id)) ?? {};
      // By an earlier run of this, or by one at the same moment.
      if (status === "saved") return undefined;
      await noteFailed(request, id);
      await askAboutRest(asked);
      if (link) return endingOf({ link });
      const why = status && ENDED_BEFORE[status];
      throw why ? new NotAgain(why, "ours") : error;
    }
  }

  const line = lineFor(home, rules, {
    ...{ approvedOf, isSameSpotIn, askAbout, findOut, noteInText },
    textChanged: (userId, place) =>
      textsChanged(userId, (each) => each === place),
  });

  const decision = {
    show,
    stillCounts,
    async yes(asked) {
      const [id, ...others] = seen(asked);
      if (!id) throw new NotAgain(NOT_THERE, "ours");
      if (others.length > 0) {
        throw new NotAgain(
          "There were several to pick from. Nothing was saved.",
          "ours",
        );
      }
      return approve(asked, id);
    },
    async choose(asked, choice) {
      if (!seen(asked).includes(choice)) {
        throw new NotAgain(
          "There was no such choice. Nothing was saved.",
          "ours",
        );
      }
      return approve(asked, choice);
    },
    async no(asked, why) {
      const ids = seen(asked);
      if (ids.length === 0) throw new NotAgain(NOT_THERE, "ours");
      await noteDenied(
        await listAnswered(asked, { answer: "no" }),
        why?.trim(),
      );
      await askAboutRest(asked);
      // By this try, or by an earlier one.
      const request = requestOf(asked, kind);
      const all = await Promise.all(ids.map((id) => readResult(request, id)));
      if (!all.some((one) => one?.status === "denied"))
        throw new NotAgain(NOBODY_HEARD, "ours");
    },
    async dropped(asked) {
      const request = requestOf(asked, kind);
      const open = await listRequest(request);
      const chosen = open.filter(({ status }) => status !== "waiting");
      // First, so that no other try starts.
      await noteDropped(request);
      for (const one of chosen) {
        // Or nobody knows, and its agent hears that.
        await findOut(one).catch(() => {});
      }
      await askAboutRest(asked);
    },
  } satisfies DecisionKind<SuggestionDetails>;

  const { putBack, tellClock, job } = line;
  return { suggest, outcome, textsChanged, decision, putBack, tellClock, job };
}
