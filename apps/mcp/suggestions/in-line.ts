import { randomUUID } from "node:crypto";
import { waitUntil } from "@vercel/functions";
import { jobIsDue } from "../clock/tell";
import {
  addAllowed,
  findAllowed,
  findOwnOpen,
  joinFromLine,
  leaveLine,
  listTurns,
  type NewSuggestion,
  nextTurn,
  noteCancelled,
  noteProposed,
  noteSaving,
  noteTooLate,
  noteUndone,
  type OpenSuggestion,
  type SavedChange,
  type Suggester,
  takeTurn,
} from "../db/suggestions";
import type { ask } from "../decisions/ask";
import { NotAgain, NotNow } from "../decisions/kind";
import { note } from "../server/note";
import { traceOf } from "../server/trace";
import {
  applyChange,
  onlyLeavesOut,
  placeOf,
  putBackIn,
  readingOf,
  undoOf,
} from "./change";
import type { Approved, Found, Home, Proposed } from "./home";
import { withdrawEmpty } from "./withdraw";

// What an agent on Allow changes or adds. It counts as approved by the owner, who isn't
// asked. So it only goes into a text that has exactly what they approved, and
// everything that says so is looked up again right before each save. What isn't
// saved at once stands in line, and `clock` goes on with it.

/** What the owner has set, as it is at that moment. Both throw when they can't tell, and then nothing is saved. */
export interface Rules {
  /** Whether this one may still change an approved text without asking. `gone` once the owner has disconnected it. `access/may-call.ts` decides that. */
  mayChange(
    userId: string,
    by: Suggester,
  ): Promise<"allowed" | "asks" | "gone">;
  /** Whether the owner has paused all agents. */
  isPaused(userId: string): Promise<boolean>;
}

/** What `suggestions.ts` does with every suggestion, whoever decides about it. */
interface Shared {
  readonly approvedOf: (change: SavedChange) => Approved;
  readonly isSameSpotIn: (
    text: string | undefined,
    change: SavedChange,
  ) => (other: OpenSuggestion) => boolean;
  /** Puts something in front of the owner. */
  readonly askAbout: (
    request: string,
    suggestion: NewSuggestion,
    save: NonNullable<Parameters<typeof ask>[2]>,
  ) => Promise<void>;
  readonly findOut: (one: OpenSuggestion, version: string) => Promise<Found>;
  readonly noteInText: (one: OpenSuggestion) => Promise<void>;
  /** What else is suggested for this text may not fit any more. */
  readonly textChanged: (userId: string, place: string) => Promise<void>;
}

const MINUTE_MS = 60_000;
/** After each turn that didn't work. That's five in 17 hours, as for the owner's yes, and one more to see what came of the last one. */
const WAITS_MS = [15, 60, 4 * 60, 12 * 60, 15].map((each) => each * MINUTE_MS);
const MOST_TURNS = WAITS_MS.length;
/** While not even that works. */
const LONGEST_WAIT_MS = 12 * 60 * MINUTE_MS;
/** When others save something in the same text or repo at the same moment. */
const TRIES = 4;
/** How long an agent waits for its own change. After that, it's as good as in line. */
const PATIENCE_MS = 20_000;
/** A job has 60 seconds. What it doesn't get to stays due. */
const JOB_MS = 35_000;

/** Somebody else, or another run of the same, was faster. */
class Crossed extends Error {}

/** What came of a press on "Put it back". `changed` when something else is there by now, and `gone` when there's no such change. */
export type UndoneAs = "done" | "changed" | "gone" | Proposed;

/** The owner says yes to a text without this change. */
const undoing = (undo: NonNullable<SavedChange["undo"]>): Approved => ({
  isIn: (text) => putBackIn(text, undo) === "already",
  addTo(text) {
    const back = putBackIn(text, undo);
    return typeof back === "string" ? undefined : back.text;
  },
});

export function lineFor(home: Home, rules: Rules, shared: Shared) {
  const { kind } = home;
  const { approvedOf, isSameSpotIn, askAbout, findOut } = shared;
  /** The job's name in `jobs.ts`. Never changes: the database knows it by that. */
  const jobName = `${kind}-in-line`;

  const nextTime = (now: Date): Promise<Date | null> => nextTurn(kind, now);

  /** Tells `clock` when that is. Never throws: without this, a look finds it out, 6 hours later at most. */
  const tellClock = (now = new Date()): Promise<void> =>
    note("when the next change in line has its turn", async () => {
      // The cache can take seconds, and nobody waits for it.
      waitUntil(jobIsDue(jobName, await nextTime(now)));
    });

  /** The owner decides about it after all, as about any other suggestion. */
  async function askInstead(
    one: OpenSuggestion,
    text: string | undefined,
  ): Promise<void> {
    const isSameSpot = isSameSpotIn(text, one.change);
    for (let left = TRIES; left > 0; left--) {
      if (await joinFromLine(one, isSameSpot)) return;
      const request = randomUUID();
      try {
        await askAbout(request, one, async (transaction) => {
          const moved = await leaveLine(transaction, one, isSameSpot, request);
          // Nothing would be in this request.
          if (moved !== "waits") throw new Crossed();
        });
        return;
      } catch (error) {
        if (!(error instanceof Crossed)) throw error;
      }
    }
    throw new NotNow("Others are suggesting changes to this text right now.");
  }

  /**
   * Saves one whose turn it is. Whatever says that it may is looked up right
   * before the commit: first what its agent may do, then whether the text is
   * what the owner approved, and then the pause. The commit only goes onto that
   * same version. So nothing that somebody else wrote ever gets in with it.
   */
  async function save(one: OpenSuggestion, turn: number): Promise<void> {
    const { userId, id, place, by } = one;
    let { change } = one;
    for (let left = TRIES; left > 0; left--) {
      const { text, version, isApproved } = await home.read(userId, place);
      // Nothing can be there before the first try.
      if (turn > 1 || left < TRIES) {
        const found = await findOut({ ...one, change }, version);
        if (found.state === "proposed") await noteProposed(one, found.link);
        if (found.state !== "nowhere") return;
      }
      const reading = readingOf(text);
      const spot = placeOf(reading, change);
      if (!spot) return noteTooLate(one);
      if (turn > MOST_TURNS) return askInstead(one, text);

      const setting = await rules.mayChange(userId, by);
      if (setting === "gone") return noteCancelled(one);
      if (setting !== "allowed" || !isApproved) return askInstead(one, text);
      // It keeps its place in line.
      if (await rules.isPaused(userId)) return;

      change = {
        ...change,
        ...(onlyLeavesOut(change) && { base: text }),
        undo: undoOf(reading, spot, change),
      };
      // Undefined when it's over since, such as when its agent was disconnected.
      if (!(await noteSaving(one, { place, change }))) return;
      const saved = await home.save(userId, place, {
        ...{ id, version, change: approvedOf(change), isProposed: false },
        text: applyChange(reading, spot, change),
      });
      if (saved === false) continue;
      if (saved !== true) return noteProposed(one, saved.link);
      await shared.noteInText({ ...one, change });
      return shared.textChanged(userId, place);
    }
    throw new NotNow("Others are changing this text right now.");
  }

  /** Whether there's still room in this hour, for others too. Without any, nothing has happened. */
  async function giveTurn(one: OpenSuggestion, now: Date): Promise<boolean> {
    const turn = await takeTurn(one, now, (turns) => {
      const wait = WAITS_MS[turns - 1] ?? LONGEST_WAIT_MS;
      return new Date(now.getTime() + wait);
    });
    if (typeof turn === "string") return turn !== "full";
    try {
      await save(one, turn);
    } catch (error) {
      // It stays in line for its next turn, as long as another one can help.
      if (!(error instanceof NotAgain) && turn <= MOST_TURNS) throw error;
      const now = await home.read(one.userId, one.place).catch(() => undefined);
      await askInstead(one, now?.text);
    }
    return true;
  }

  /** Puts a change in line, and saves it at once if it can have its turn. Undefined when the owner has to decide after all. */
  async function add(suggestion: NewSuggestion, text: string | undefined) {
    const now = new Date();
    const isSameSpot = isSameSpotIn(text, suggestion.change);
    const added = await addAllowed(suggestion, isSameSpot, now);
    if (!added) return undefined;
    const { id, isNew, empty } = added;
    await withdrawEmpty(empty);
    const one = isNew && (await findOwnOpen(kind, suggestion.by, id));
    if (one) {
      const save = async () => {
        await giveTurn(one, now);
      };
      await note("a change on Allow", save, { patienceMs: PATIENCE_MS });
      await tellClock();
    }
    return id;
  }

  /** For `clock`: one after the other, because each makes a new version of its repo. One that fails doesn't stop the others. */
  async function run(now: Date): Promise<void> {
    const until = Date.now() + JOB_MS;
    const isFull = new Set<string>();
    for (const one of await listTurns(kind, now)) {
      if (Date.now() > until) return;
      if (isFull.has(one.userId)) continue;
      try {
        if (!(await giveTurn(one, now))) isFull.add(one.userId);
      } catch (error) {
        console.error(`A change in line wasn't saved: ${traceOf(error)}`);
      }
    }
  }

  /**
   * Takes a change out of its text again. Only for the owner's own press, so it
   * counts as approved by them, and it's fine that the text has something else
   * in it that isn't. Nothing is changed when that paragraph is another one by
   * now.
   */
  async function putBack(userId: string, id: string): Promise<UndoneAs> {
    for (let left = TRIES; left > 0; left--) {
      // Each time, because another press can have done it meanwhile.
      const one = await findAllowed(userId, kind, id);
      const undo = one?.change.undo;
      if (!one || !undo) return "gone";
      const { place } = one;
      const { text, version } = await home.read(userId, place);
      const back = putBackIn(text, undo);
      if (back === "changed") return "changed";
      const change = undoing(undo);
      const isNone = undo.was === undefined;
      const saved =
        back === "already" ||
        (await home.save(userId, place, {
          ...{ id, version, text: back.text, change },
          ...{ isProposed: false, isUndo: true },
        }));
      if (saved === false) continue;
      // Also while it waits in a pull request: they've decided what counts.
      if (isNone) await home.noteNone(userId, place);
      else await home.noteApproved(userId, place, change);
      await noteUndone(one);
      await shared.textChanged(userId, place);
      return saved === true ? "done" : saved;
    }
    throw new NotNow("Others are changing this text right now.");
  }

  return {
    add,
    putBack,
    tellClock,
    job: { name: jobName, due: nextTime, run },
  };
}
