import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import {
  addSuggestion,
  endOutdated,
  endUnreadable,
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
  readAgentName,
  readResult,
  type SavedChange,
  takeLook,
} from "../db/suggestions";
import { ask } from "../decisions/ask";
import { delegationAbout } from "../decisions/delegation";
import {
  type Answered,
  type Asked,
  type DecisionKind,
  type Ending,
  NotAgain,
  NotNow,
  type Shown,
} from "../decisions/kind";
import { quoted } from "../notify/quoted";
import { note } from "../server/note";
import { changeInShort } from "../texts/in-short";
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

/** The owner can find the affected spec in the index by its place. */
type ShownSuggestion = Shown<SuggestionDetails> & { readonly place: string };

/** What came of a suggestion, for the agent that made it. */
const OUTCOMES = {
  waiting:
    "The owner hasn't decided yet. They can take as long as they like, so check again later, and don't suggest it again.",
  // Also once all tries have failed, until the owner has another go or drops it.
  saving:
    "It was approved. As far as Agent Tools knows, it isn't in the text yet, so check again later.",
  saved: "It was approved, and it's in the text.",
  proposed:
    "It was approved and waits in a pull request because it couldn't be saved right away. It's in the text once that's merged. Don't suggest it again.",
  reworded:
    "It was approved, and its pull request was merged with other words. Read the text to see what it says now.",
  closed:
    "It was approved, but its pull request was closed without merging, so it isn't in the text. Suggest it again only if asked.",
  failed: "It was approved, but it couldn't be saved. The owner can try again.",
  dropped:
    "It was approved, but it couldn't be saved and was dropped. The last try may still have worked, so read the text to be sure.",
  denied: "It was denied.",
  outdated:
    "The text has changed since, so this no longer fits. Read it again, and suggest it again if it's still needed.",
  replaced: "You suggested something else for the same paragraph since.",
  cancelled: "It ended when the owner disconnected you.",
  gone: "Nothing can be saved there any more, so it ended. The owner disconnected the place where the text is, or it's gone.",
} as const;

export interface Outcome {
  readonly id: string;
  readonly status: keyof typeof OUTCOMES;
  readonly message: string;
  /** The reason supplied with a no. */
  readonly answer?: string;
  readonly answeredForOwner?: { readonly by: string; readonly at: string };
  /** Of the pull request, when it's in one. */
  readonly link?: string;
}

type Saved = Pick<Outcome, "id" | "status">;
type PickRequest = (waiting: readonly OpenSuggestion[]) => string | undefined;

/** When others save or suggest something for the same text at the same moment. */
const TRIES = 4;
/** As many characters of an agent's words as a list has room for. */
const MOST_TOLD = 300;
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
const ENDED_BEFORE: Partial<Record<Outcome["status"], string>> = {
  replaced: "The agent has suggested something else since. Nothing was saved.",
  cancelled:
    "You disconnected the agent that suggested this. Nothing was saved.",
  gone: "Nothing can be saved there any more. Nothing was saved.",
};

/** As Postgres takes them. An agent can send anything. */
const ID = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

const outcomeOf = ({
  id,
  status,
  answer,
  link,
}: Omit<Outcome, "message">): Outcome => ({
  id,
  status,
  message: OUTCOMES[status],
  ...(answer && { answer }),
  ...(link && { link }),
});

/** The ID of a request is what its decision is about. */
const requestOf = ({ userId, about }: Asked, kind: string): OneRequest => ({
  ...{ userId, kind, request: about },
});

// A linked draft belongs to one exact base, even when the paragraph still
// matches. A legacy suggestion follows its paragraph as before.
const atVersion = (one: OpenSuggestion, version: string) =>
  !one.hasPull || one.pullBase === version;

/** Of these, what still fits the text, where it goes, and the whole text with it. */
const fitting = (
  reading: Reading,
  suggestions: readonly OpenSuggestion[],
  version: string,
) =>
  suggestions.flatMap((suggestion) => {
    if (!atVersion(suggestion, version)) return [];
    const { change } = suggestion;
    const place = placeOf(reading, change);
    if (!place) return [];
    return [{ suggestion, place, after: applyChange(reading, place, change) }];
  });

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
 * its tools, `textsChanged` is for itself, and `decision` is its entry in
 * `decision-kinds.ts`.
 */
export function suggestionsFor(home: Home) {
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
    { userId, agentId, place, change }: NewSuggestion,
    agentName: string,
    save: NonNullable<Parameters<typeof ask>[2]>,
  ): Promise<void> {
    const isNew = change.before === undefined;
    const { ours, theirs } = await nameOf(userId, place, isNew);
    const notice = {
      title: `Approval: ${ours}`,
      from: agentName,
      text: isNew ? "suggests a new one." : "suggests a change.",
    };
    await ask(
      userId,
      { kind, about: request, notice: { ...notice, agentId }, named: theirs },
      save,
    );
  }

  /** The first one for its paragraph: saved together with the decision about it, or not at all. */
  async function startRequest(
    suggestion: NewSuggestion,
    agentName: string,
    pick: PickRequest,
  ): Promise<Saved> {
    const request = randomUUID();
    const saved: Saved[] = [];
    await askAbout(request, suggestion, agentName, async (transaction) => {
      const added = await addSuggestion(transaction, suggestion, (waiting) =>
        pick(waiting) ? undefined : request,
      );
      if (!added?.isNew) throw new Crossed();
      saved.push(added);
    });
    const [one] = saved;
    if (!one) throw new Error("A suggestion wasn't saved with its decision.");
    return one;
  }

  /**
   * Asks the owner about a change to a text, whatever the agent may do without
   * asking. A second one for the same paragraph joins the first, and then the
   * owner picks one. The same one again changes nothing.
   */
  async function suggest(
    { userId, agentId }: { readonly userId: string; readonly agentId: string },
    place: string,
    change: Change,
    pull?: NewSuggestion["pull"],
  ): Promise<Outcome> {
    const current = await home.read(userId, place);
    if (pull && current.version !== pull.baseSha)
      throw new ToolError(
        "not_allowed",
        "The repository changed while the draft was opening. Check the draft on GitHub.",
      );
    const reading = readingOf(current.text);
    const checked = checkChange(reading, place, change);
    const spot = placeOf(reading, checked);
    if (!spot) throw new Error("A change that was just found doesn't fit.");
    checkResult(reading, applyChange(reading, spot, checked));

    const suggestion = {
      userId,
      agentId,
      kind,
      place,
      change: checked,
      ...(pull && { pull }),
    };
    // Or they'd count for this agent's limit forever.
    await withdrawEmpty(await endUnreadable({ agentId }));
    const name = await readAgentName(userId, agentId);
    const pick: PickRequest = (waiting) =>
      fitting(reading, waiting, current.version).find(
        (other) => other.place.start === spot.start,
      )?.suggestion.request;
    for (let left = TRIES; left > 0; left--) {
      const joined = await joinRequest(suggestion, pick);
      if (joined) return outcomeOf(joined);
      try {
        return outcomeOf(await startRequest(suggestion, name, pick));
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
    const maybe = {
      id,
      since,
      change,
      version,
      ...(chosen.hasPull && {
        pull: { agentId: chosen.agentId, request: chosen.request },
      }),
    };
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
      // The last try may have worked, though its answer got lost.
      if (await takeLook(own)) await findOut(own);
      return;
    }
    const current = await home.read(own.userId, own.place);
    if (
      !atVersion(own, current.version) ||
      !placeOf(readingOf(current.text), own.change)
    ) {
      await withdrawEmpty(await endOutdated([own]));
    }
  }

  /** What came of an agent's own suggestion. */
  async function outcome(agentId: string, id: string): Promise<Outcome> {
    const missing = new ToolError("not_found", "You have no such suggestion.");
    if (!ID.test(id)) throw missing;
    const own = await findOwnOpen(kind, agentId, id);
    // While the home can't be reached, what was noted last is still true. The
    // owner reads what's wrong with it.
    if (own) await lookAfter(own).catch(() => {});
    else await withdrawEmpty(await endUnreadable({ agentId }));
    const found = await fetchOutcome(kind, agentId, id);
    if (!found) throw missing;
    const { userId, request, result } = found;
    const answeredForOwner = [
      "saving",
      "saved",
      "proposed",
      "reworded",
      "closed",
      "failed",
      "dropped",
      "denied",
    ].includes(result.status)
      ? await delegationAbout(userId, kind, request)
      : undefined;
    return {
      ...outcomeOf({ id, ...result }),
      ...(answeredForOwner && { answeredForOwner }),
    };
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
      const isWaiting = ({ status }: OpenSuggestion) => status === "waiting";
      const waiting = own.filter(isWaiting);
      if (isGone(place)) {
        await withdrawEmpty(await endOutdated(waiting, "gone"));
      } else if (isChanged(place)) {
        const lookThrough = async () => {
          const { text, version } = await home.read(userId, place);
          const reading = readingOf(text);
          const outdated = waiting.filter(
            (one) => !atVersion(one, version) || !placeOf(reading, one.change),
          );
          await withdrawEmpty(await endOutdated(outdated));
          for (const chosen of own) {
            if (!isWaiting(chosen)) await findOut(chosen, version);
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

  /** What waits in a request and fits the text as it is now. What doesn't has ended with this, unless it only looks. */
  async function readRequest(asked: Asked, onlyLooks = false) {
    for (;;) {
      const waiting = await listWaitingIn(asked);
      const [first] = waiting;
      if (!first) {
        if (!onlyLooks) await endUnreadable(requestOf(asked, kind));
        return undefined;
      }
      // What waits there ends with the next look, and nobody can act on it until then.
      if (onlyLooks && (await home.isClosed?.(asked.userId, first.place))) {
        return undefined;
      }
      const current = await home.read(asked.userId, first.place);
      const reading = readingOf(current.text);
      const fits = fitting(reading, waiting, current.version).filter(
        ({ after }) => canBeShown(reading, after),
      );
      if (onlyLooks) return fits.length > 0 ? { reading, fits } : undefined;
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
  async function readWaiting(asked: Asked, onlyLooks: boolean) {
    const waiting = await readRequest(asked, onlyLooks);
    return (
      waiting && {
        ...{ before: waiting.reading.text, fits: waiting.fits },
        version: undefined,
      }
    );
  }

  async function show(
    asked: Asked,
    { onlyLooks = false } = {},
  ): Promise<ShownSuggestion | undefined> {
    const { said } = asked;
    // They dropped what they answered, so nothing is left to decide.
    if (asked.version !== undefined && !said) return undefined;
    const found = await (said
      ? readAnswered(asked, said)
      : readWaiting(asked, onlyLooks));
    const { before = "", fits = [], version } = found ?? {};
    const [first, ...others] = fits;
    if (!first) return undefined;

    const { place, change } = first.suggestion;
    const isNew = change.before === undefined;
    const { ours, theirs } = await nameOf(asked.userId, place, isNew);
    const choices = fits.map(({ suggestion }) => ({
      value: suggestion.id,
      from: {
        agentId: suggestion.agentId,
        name: suggestion.agentName,
        returnsTo: suggestion.agentReturnsTo,
      },
      words: suggestion.change.why,
    }));
    return {
      title: isNew ? `Add a ${ours}` : `Change ${ours}`,
      version:
        version ?? idsOf(fits.map(({ suggestion }) => suggestion)).join(" "),
      place,
      details: {
        ...(theirs !== undefined && { theirName: theirs }),
        before,
        suggestions: fits.map(({ suggestion: { id }, after }) => ({
          id,
          after,
        })),
      },
      ...(others.length === 0
        ? { from: choices[0]?.from, words: choices[0]?.words }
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
    const { text, version } = await home.read(asked.userId, first.place);
    const reading = readingOf(text);
    return fitting(reading, answered, version).some(({ after }) =>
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
      await askAbout(request, first, first.agentName, async (transaction) => {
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
      // A draft was already published for this specific choice. The home
      // verifies that exact PR and revision, never attempts a direct save.
      const found = chosen.hasPull
        ? { state: "proposed" as const }
        : await findOut({ ...chosen, change }, version);
      if (found.state === "saved") return undefined;
      if (found.state === "reworded" || found.state === "closed") return found;
      const reading = readingOf(before);
      const spot = placeOf(reading, change);
      if (!spot || !atVersion(chosen, version)) {
        await noteTooLate(chosen);
        throw new NotAgain(HAS_CHANGED, "ours");
      }
      if (onlyLeavesOut(change)) change = { ...change, base: before };
      // Once more, because the owner may have dropped it meanwhile.
      if (!(await noteSaving(chosen, { place, change })))
        throw new NotAgain(HAS_CHANGED, "ours");
      const saved = await home
        .save(userId, place, {
          ...{ id, version, change: approvedOf(change) },
          text: applyChange(reading, spot, change),
          isProposed: found.state === "proposed",
          ...(chosen.hasPull && {
            pull: { agentId: chosen.agentId, request: chosen.request },
          }),
        })
        .catch(async (error: unknown) => {
          if (chosen.hasPull && error instanceof NotAgain)
            await noteTooLate(chosen);
          throw error;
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
      return chosen.hasPull
        ? {
            line: "Ready for review on GitHub. Merge it there.",
            link: proposed.link,
          }
        : endingOf(proposed);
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

  const decision = {
    keepHistory: true,
    noWords: "reason",
    async askedByAgent(asked: Asked, agentId: string) {
      return (await listRequest(requestOf(asked, kind))).some(
        (suggestion) => suggestion.agentId === agentId,
      );
    },
    show,
    told({ title, words, choices = [], details }) {
      const { theirName, before = "", suggestions = [] } = details ?? {};
      const name = theirName ? `, called ${quoted(theirName, MOST_TOLD)}` : "";
      const whys =
        choices.length > 0 ? choices.map((one) => one.words) : [words];
      const each = suggestions.map(({ after }, index) => {
        const why = whys[index];
        const what = changeInShort(before, after);
        return why ? `${what} Why: ${quoted(why, MOST_TOLD)}` : what;
      });
      const all =
        each.length > 1
          ? each.map((one, index) => `Choice ${index + 1}: ${one}`)
          : each;
      return { summary: `${title}${name}. ${all.join(" ")}` };
    },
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
      await noteDenied(await listAnswered(asked, { answer: "no" }), why);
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

  return { suggest, outcome, textsChanged, decision };
}
