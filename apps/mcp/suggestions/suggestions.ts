import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import {
  addSuggestion,
  endOutdated,
  fetchOutcome,
  findOwnWaiting,
  isResultOf,
  joinRequest,
  listRequest,
  listWaiting,
  moveWaiting,
  type NewSuggestion,
  noteAttempt,
  noteChosen,
  noteDenied,
  noteDropped,
  noteFailed,
  noteOutdated,
  noteSaved,
  type OpenSuggestion,
  readAgentName,
  readStatus,
  tidySuggestions,
} from "../db/suggestions";
import { ask } from "../decisions/ask";
import {
  type Asked,
  type DecisionKind,
  NotAgain,
  type Shown,
} from "../decisions/kind";
import {
  applyChange,
  type Change,
  canBeShown,
  checkChange,
  checkResult,
  placeOf,
  type Reading,
  readingOf,
  timesIn,
} from "./change";
import type { CurrentText, Home } from "./home";

/** What the page shows. The owner's answer counts for exactly this. */
export interface SuggestionDetails {
  /** The whole text as it is now. Empty when there's none yet. */
  readonly before: string;
  /** More than one when agents want something else for the same paragraph. */
  readonly suggestions: readonly {
    /** The choice that stands for it, when there are several. */
    readonly id: string;
    /** The whole text as it would be. */
    readonly after: string;
  }[];
}

/** What came of a suggestion, for the agent that made it. */
const OUTCOMES = {
  waiting:
    "The owner hasn't decided yet. They can take as long as they like, so check again later, and don't suggest it again.",
  saving: "The owner said yes, and it's being saved.",
  saved: "The owner said yes, and it's in the text.",
  failed: "The owner said yes, but it couldn't be saved. They know that.",
  denied: "The owner said no.",
  outdated:
    "The text has changed since, so this no longer fits. Read it again, and suggest it again if it's still needed.",
  replaced: "You suggested something else for the same paragraph since.",
  cancelled: "It ended when the owner disconnected you.",
} as const;

export interface Outcome {
  readonly id: string;
  readonly status: keyof typeof OUTCOMES;
  readonly message: string;
  /** What the owner wrote with a no. */
  readonly answer?: string;
}

type Saved = Pick<Outcome, "id" | "status">;
type PickRequest = (waiting: readonly OpenSuggestion[]) => string | undefined;

/** When others save or suggest something for the same text at the same moment. */
const TRIES = 4;

/** Somebody was faster with the first suggestion for this paragraph. */
class Crossed extends Error {}

const HAS_CHANGED =
  "The text has changed since, so this no longer fits. Nothing was saved.";

const outcomeOf = ({ id, status }: Saved, answer?: string): Outcome => ({
  id,
  status,
  message: OUTCOMES[status],
  ...(answer && { answer }),
});

/** Of these, what still fits the text, where it goes, and the whole text with it. */
const fitting = (reading: Reading, suggestions: readonly OpenSuggestion[]) =>
  suggestions.flatMap((suggestion) => {
    const { change } = suggestion;
    const place = placeOf(reading, change);
    if (!place) return [];
    return [{ suggestion, place, after: applyChange(reading, place, change) }];
  });

const idsOf = (suggestions: readonly OpenSuggestion[]) =>
  suggestions.map(({ id }) => id);

/** The suggestions that the owner saw when they answered. */
function seen({ version }: Asked): string[] {
  if (!version) throw new Error("An answer doesn't say what it's about.");
  return version.split(" ");
}

/** What to count, to see whether a change is in a text. */
const linesOf = ({ change }: OpenSuggestion) =>
  change.after || (change.before ?? "");

/**
 * Whether an earlier try saved it, though its answer got lost. Somebody may
 * have changed the text again since.
 */
function isSavedIn(
  current: CurrentText | undefined,
  suggestion: OpenSuggestion,
): boolean {
  const { attempt, change } = suggestion;
  if (!attempt || !current) return false;
  if (isResultOf(attempt, current.text)) return true;
  const times = timesIn(current.text, linesOf(suggestion));
  return change.after ? times > attempt.times : times < attempt.times;
}

/**
 * Suggested changes to the texts of one home. `suggest` and `outcome` are for
 * its tools, `textChanged` is for itself, and `decision` is its entry in
 * `decision-kinds.ts`.
 */
export function suggestionsFor(home: Home) {
  const { kind } = home;

  /** Puts something in front of the owner. It has no end, because waiting does no harm. */
  const askAbout = (
    request: string,
    { userId, place, change }: NewSuggestion,
    agentName: string,
    save: NonNullable<Parameters<typeof ask>[2]>,
  ) =>
    ask(
      userId,
      {
        kind,
        about: request,
        notice: {
          title: `Suggestion: ${home.nameOf(place)}`,
          from: agentName,
          text:
            change.before === undefined
              ? "suggests a new one."
              : "suggests a change.",
        },
      },
      save,
    );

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
  ): Promise<Outcome> {
    await tidySuggestions();
    const reading = readingOf((await home.read(userId, place))?.text);
    const checked = checkChange(reading, change);
    const spot = placeOf(reading, checked);
    if (!spot) throw new Error("A change that was just found doesn't fit.");
    checkResult(reading, applyChange(reading, spot, checked));

    const suggestion = { userId, agentId, kind, place, change: checked };
    const name = await readAgentName(userId, agentId);
    const pick: PickRequest = (waiting) =>
      fitting(reading, waiting).find(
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

  /** What came of an agent's own suggestion. */
  async function outcome(agentId: string, id: string): Promise<Outcome> {
    const own = await findOwnWaiting(kind, agentId, id);
    if (own) {
      const current = await home.read(own.userId, own.place);
      if (!placeOf(readingOf(current?.text), own.change)) {
        await endOutdated(own, [own]);
      }
    }
    const found = await fetchOutcome(kind, agentId, id);
    if (!found) {
      throw new ToolError("not_found", "You have no such suggestion.");
    }
    return outcomeOf({ id, status: found.status }, found.answer);
  }

  /**
   * For whoever has the texts, when one has changed: what no longer fits leaves
   * Approvals at once, and not only when the owner looks.
   */
  async function textChanged(userId: string, place: string): Promise<void> {
    const text = { userId, kind, place };
    const waiting = await listWaiting(text);
    if (waiting.length === 0) return;
    const reading = readingOf((await home.read(userId, place))?.text);
    await endOutdated(
      text,
      waiting.filter(({ change }) => !placeOf(reading, change)),
    );
  }

  /** What waits in a request and fits the text as it is now. What doesn't has ended with this. */
  async function readRequest(userId: string, request: string) {
    for (;;) {
      const waiting = (await listRequest(userId, kind, request)).filter(
        ({ status }) => status === "waiting",
      );
      const [first] = waiting;
      if (!first) return undefined;
      const reading = readingOf((await home.read(userId, first.place))?.text);
      const fits = fitting(reading, waiting).filter(({ after }) =>
        canBeShown(reading, after),
      );
      const known = new Set(fits.map(({ suggestion }) => suggestion));
      await noteOutdated(
        first,
        waiting.filter((suggestion) => !known.has(suggestion)),
      );
      // When all have ended, another one may have joined them just before.
      if (fits.length > 0) return { reading, fits };
    }
  }

  /** What the owner said yes to, for as long as it isn't in the text. */
  async function readAnswered({ userId, about }: Asked, ids: string[]) {
    const answered = (await listRequest(userId, kind, about)).filter(({ id }) =>
      ids.includes(id),
    );
    const [first] = answered;
    if (!first) return undefined;
    const reading = readingOf((await home.read(userId, first.place))?.text);
    return { reading, fits: fitting(reading, answered) };
  }

  async function show(
    asked: Asked,
  ): Promise<Shown<SuggestionDetails> | undefined> {
    const { reading, fits } =
      (asked.version
        ? await readAnswered(asked, seen(asked))
        : await readRequest(asked.userId, asked.about)) ?? {};
    const [first, ...others] = fits ?? [];
    if (!reading || !fits || !first) return undefined;

    const { place } = first.suggestion;
    const verb = reading.text === undefined ? "Add" : "Change";
    const said = fits.map(({ suggestion }) => ({
      value: suggestion.id,
      from: {
        name: suggestion.agentName,
        returnsTo: suggestion.agentReturnsTo,
      },
      words: suggestion.change.why,
    }));
    return {
      title: `${verb} ${home.nameOf(place)}`,
      version: idsOf(fits.map(({ suggestion }) => suggestion)).join(" "),
      details: {
        before: reading.text ?? "",
        suggestions: fits.map(({ suggestion: { id }, after }) => ({
          id,
          after,
        })),
      },
      ...(others.length === 0
        ? { from: said[0]?.from, words: said[0]?.words }
        : { line: `${fits.length} suggestions to pick from`, choices: said }),
    };
  }

  /**
   * After an answer: what the owner hasn't seen gets a decision of its own.
   * It came between the moment they looked and now.
   */
  async function askAboutRest({ userId, about }: Asked): Promise<void> {
    const { fits = [] } = (await readRequest(userId, about)) ?? {};
    const first = fits[0]?.suggestion;
    if (!first) return;
    const request = randomUUID();
    await askAbout(request, first, first.agentName, (transaction) =>
      moveWaiting(transaction, first, request),
    );
  }

  const findOpen = async ({ userId, about }: Asked, id: string) =>
    (await listRequest(userId, kind, about)).find((one) => one.id === id);

  /** Saves it once, however often it's called and wherever it stopped before. */
  async function save(asked: Asked, id: string, place: string): Promise<void> {
    const { userId } = asked;
    for (let left = TRIES; left > 0; left--) {
      const current = await home.read(userId, place);
      // After the text, to know of a save that another run of this has just made.
      const suggestion = await findOpen(asked, id);
      if (!suggestion) throw new NotAgain(HAS_CHANGED);
      if (isSavedIn(current, suggestion)) return noteSaved(suggestion);

      const { change, agentName } = suggestion;
      const reading = readingOf(current?.text);
      const spot = placeOf(reading, change);
      if (!spot) {
        await noteOutdated(suggestion, [suggestion]);
        throw new NotAgain(HAS_CHANGED);
      }
      const text = applyChange(reading, spot, change);
      const version = current?.version;
      const isNoted = await noteAttempt(id, {
        text,
        times: timesIn(reading.text ?? "", linesOf(suggestion)),
      });
      if (!isNoted) throw new NotAgain(HAS_CHANGED);
      const next = { text, version, by: agentName, why: change.why };
      if (await home.save(userId, place, next)) return noteSaved(suggestion);
    }
    throw new ToolError("upstream", "Others are changing this text right now.");
  }

  async function approve(asked: Asked, id: string): Promise<void> {
    const { userId } = asked;
    try {
      const open = await findOpen(asked, id);
      if (!open) throw new NotAgain(HAS_CHANGED);
      await noteChosen(open);
      await save(asked, id, open.place);
    } catch (error) {
      if (!(error instanceof NotAgain)) throw error;
      const status = await readStatus(userId, id);
      // By an earlier run of this, or by one at the same moment.
      if (status === "saved") return;
      await noteFailed(id);
      await askAboutRest(asked);
      throw status === "replaced"
        ? new NotAgain(
            "The agent has suggested something else since. Nothing was saved, and the new one waits for you.",
          )
        : error;
    }
  }

  const decision: DecisionKind<SuggestionDetails> = {
    show,
    async yes(asked) {
      const [id, ...others] = seen(asked);
      if (!id || others.length > 0) {
        throw new NotAgain(
          "There were several to pick from. Nothing was saved.",
        );
      }
      await approve(asked, id);
    },
    async choose(asked, choice) {
      if (!seen(asked).includes(choice)) {
        throw new NotAgain("There was no such choice. Nothing was saved.");
      }
      await approve(asked, choice);
    },
    async no(asked, why) {
      const ids = new Set(seen(asked));
      const open = await listRequest(asked.userId, kind, asked.about);
      await noteDenied(
        open.filter(({ id }) => ids.has(id)),
        why?.trim(),
      );
      await askAboutRest(asked);
    },
    async dropped(asked) {
      const open = await listRequest(asked.userId, kind, asked.about);
      await noteDropped(idsOf(open));
      await askAboutRest(asked);
    },
  };

  return { suggest, outcome, textChanged, decision };
}
