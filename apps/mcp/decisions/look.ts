import { createHash } from "node:crypto";
import { z } from "zod";
import { agentIdentities, shortAgentName } from "../db/agent-profiles";
import {
  countOpen,
  type Decision,
  decisionMessageSenders,
  decisionRunWorkers,
  decisionSuggestionSenders,
  endUndecided,
  listDecisions,
  listPastDeadline,
  readAsker,
  readDecisionState,
  readIfPossible,
  type Unreadable,
} from "../db/decisions";
import type { DecisionStatus } from "../db/schema/decisions";
import { quoted } from "../notify/quoted";
import { inTime, problemOf, TO_SHOW } from "./failures";
import type { Answered, Asker, Shown, Told } from "./kind";
import { askedOf, kindNames, kindOf, saidIn } from "./kinds";

/** What the pages show of decisions. Nothing here answers one. */

export {
  answeredDecisionIds,
  latestNotification,
  notificationDecisionSenders,
  notificationRequestExists,
  pageVersion,
  taskDecisions,
  withdrawnIds,
} from "../db/decisions";
export type { Decision, Unreadable };

/** What one that can't be read is called, because nobody knows what it's about. */
export const UNREADABLE = "One request can't be shown";

const DAY_MS = 24 * 60 * 60_000;

/** Which buttons a decision has. */
export interface Buttons {
  readonly yes: boolean;
  /** One for each of `Shown.choices`. */
  readonly choose: boolean;
  readonly no: boolean;
  /**
   * For one whose answer can't be carried out. Not when something else is there
   * by now and the answer doesn't count for that. The same when nothing is left
   * and its kind has said that trying again won't help. In any other case the
   * answer can still work, or has worked already, so it's there: its kind
   * compares before it does anything.
   */
  readonly tryAgain: boolean;
  readonly drop: boolean;
}

/** A decision as things are now. */
export interface PresentedDecision extends Decision {
  readonly requester?: Asker | undefined;
  readonly withdrawnBy?: Asker | undefined;
}

export interface LookedUp extends PresentedDecision {
  /** Undefined when it can't be shown now, or not any more. Then nobody can answer it either. */
  readonly shown: Shown | undefined;
  /** It has another version now than the one that the owner answered. So it isn't shown: under "You approved", it would look like that. */
  readonly hasChanged: boolean;
  /** It has changed or nothing is left of it, and its kind can't say right now whether the answer still counts. */
  readonly isUnsure: boolean;
  /** Stands for all of what the owner is shown, with its version. Their answer has to bring it back. */
  readonly seen: string | undefined;
  readonly can: Buttons;
}

function messageKind(kind: string) {
  return (
    kind === "message-task" ||
    kind === "message-question" ||
    kind === "message-update"
  );
}

const suggestionDetails = z.object({
  suggestions: z.array(z.object({ id: z.uuid() })),
});

/** The content of a receipt stays sealed as it was. Its identity is looked up for display. */
async function currentAttribution(
  userId: string,
  entries: { decision: Decision; shown?: Shown | undefined }[],
) {
  const [messages, suggestions, workers] = await Promise.all([
    decisionMessageSenders(
      userId,
      entries.flatMap(({ decision }) =>
        messageKind(decision.kind) && !decision.askedBy ? [decision.id] : [],
      ),
    ),
    decisionSuggestionSenders(
      userId,
      entries.flatMap(
        ({ shown }) =>
          suggestionDetails
            .safeParse(shown?.details)
            .data?.suggestions.map(({ id }) => id) ?? [],
      ),
    ),
    decisionRunWorkers(
      userId,
      entries.flatMap(({ decision }) =>
        (decision.kind === "worker-update" || decision.kind === "run-asks") &&
        !decision.askedBy &&
        z.uuid().safeParse(decision.about).success
          ? [decision.about]
          : [],
      ),
    ),
  ]);
  const refs = entries.map(({ decision, shown }) => {
    const askedBy = decision.askedBy;
    const requester =
      askedBy && "agentId" in askedBy
        ? askedBy.agentId
        : (messages.get(decision.id) ??
          workers.get(decision.about) ??
          undefined);
    const firstSuggestion = suggestionDetails.safeParse(shown?.details).data
      ?.suggestions[0]?.id;
    const source =
      shown?.from?.agentId ??
      (shown?.from && firstSuggestion && suggestions.get(firstSuggestion)) ??
      requester;
    const choices = shown?.choices?.map(
      (choice) =>
        choice.from?.agentId ?? suggestions.get(choice.value) ?? requester,
    );
    return { decision, shown, requester, source, choices };
  });
  const identities = await agentIdentities(
    userId,
    refs.flatMap(({ decision, requester, source, choices }) => [
      requester,
      source,
      decision.ending?.withdrawal?.actor?.agentId,
      ...(choices ?? []),
    ]),
  );
  const current = (
    from: Asker | undefined,
    agentId?: string,
  ): Asker | undefined => {
    const identity = agentId && identities.get(agentId);
    return identity && agentId ? { ...identity, agentId } : from;
  };
  return refs.map(({ decision, shown, requester, source, choices }) => {
    const agent = current(undefined, requester);
    const from = current(shown?.from, source);
    const actor = decision.ending?.withdrawal?.actor;
    return {
      decision: {
        ...decision,
        ...(agent &&
          messageKind(decision.kind) && {
            title: decision.title.replace(
              /^(Task|Question): “[^:]*: /u,
              (_, kind: string) =>
                `${kind}: “${quoted(shortAgentName(agent.name), 21).slice(1, -1)}: `,
            ),
          }),
        requester: agent ?? from,
        withdrawnBy: current(actor, actor?.agentId),
      },
      shown: shown && {
        ...shown,
        ...(from && { from }),
        ...(shown.choices && {
          choices: shown.choices.map((choice, at) => {
            const from = choice.from && current(choice.from, choices?.[at]);
            return { ...choice, ...(from && { from }) };
          }) as Shown["choices"],
        }),
      },
    };
  });
}

async function presentRecorded(userId: string, decisions: Decision[]) {
  const presented = await currentAttribution(
    userId,
    decisions.map((decision) => ({
      decision,
      shown: decision.context as Shown | undefined,
    })),
  );
  return presented.map(({ decision, shown }) => ({
    ...decision,
    context: shown,
  }));
}

/** The owner's page can use the same form to decline or to send a reply. The tool names them separately. */
export function delegatedChoices(decision: LookedUp) {
  const { can } = decision;
  const noWords = kindOf(decision)?.noWords;
  if (kindOf(decision)?.ownerOnly || decision.shown?.ownerOnly)
    return {
      yes: false,
      no: false,
      choice: false,
      answer: false,
      reason: false,
    };
  return {
    yes: can.yes,
    no: can.no && noWords !== "answer",
    choice: can.choose,
    answer: can.no && noWords === "answer",
    reason: can.no && noWords === "reason",
  };
}

/** A form changes some characters on their way, such as new lines. So the version is encoded. */
function seenOf({ id }: Decision, shown: Shown): string {
  const all = createHash("sha256")
    .update(JSON.stringify([id, shown]))
    .digest("hex");
  return `${all}.${Buffer.from(shown.version).toString("base64url")}`;
}

/** The version in what comes back with an answer, if there's one. It comes from a page, so it can be anything. */
export function versionIn(seen: string): string | undefined {
  const [, version] = seen.split(".");
  return version ? Buffer.from(version, "base64url").toString() : undefined;
}

/** Where it is. `clock` may not have noted yet that its time is over. */
export const statusOf = ({
  status,
  endsAt,
}: Pick<Decision, "status" | "endsAt">): DecisionStatus =>
  status === "waiting" && endsAt && endsAt <= new Date() ? "late" : status;

export async function notificationDecisionState(userId: string, id: string) {
  const row = await readDecisionState(userId, id);
  if (!row) return undefined;
  return {
    ...(statusOf({ ...row, endsAt: row.endsAt ?? undefined }) === "late" && {
      expired: true,
    }),
    withdrawn: row.status === "withdrawn" && !row.successor,
    ...(row.successor && { superseded: true }),
    answered:
      row.answer === "yes" || row.answer === "no" || row.answer === "choice",
    waiting:
      statusOf({ ...row, endsAt: row.endsAt ?? undefined }) === "waiting",
  };
}

/** Asks the kind whether an answer to an earlier version counts. Most kinds never say so. */
export async function stillCounts(
  decision: Decision,
  version: string,
  said: Answered,
): Promise<boolean> {
  const kind = kindOf(decision);
  const does = { yes: kind?.yes, no: kind?.no, choice: kind?.choose };
  if (!kind?.stillCounts || !does[said.answer]) return false;
  const asked = { ...askedOf(decision), version };
  return inTime(kind.stillCounts(asked, said), TO_SHOW);
}

/** The same for the answer of a stuck one. No when nobody answered, and undefined when nobody can tell right now. */
async function canGoOn(decision: Decision): Promise<boolean | undefined> {
  const version = decision.saved?.version;
  const said = saidIn(decision);
  if (version === undefined || !said) return false;
  try {
    return await stillCounts(decision, version, said);
  } catch (error) {
    problemOf(error, `Looking whether a ${decision.kind} still counts`);
    return undefined;
  }
}

/** For an agent that only looks, nothing is saved: what's over is only left out of its answer, and ends when somebody else looks. */
interface HowToLook {
  readonly onlyLooks?: boolean;
}

/** Looks up what a decision is about, unless it's over. When there's nothing left to decide, that ends it. */
export async function lookUp(
  decision: Decision,
  { onlyLooks = false }: HowToLook = {},
): Promise<LookedUp> {
  const kind = kindOf(decision);
  let { problem } = decision;
  let status = statusOf(decision);
  const isWaiting = status === "waiting";
  const isStuck = status === "stuck" && kind !== undefined;
  const isOpen = isWaiting || isStuck || status === "answered";
  let shown: Shown | undefined;
  let seen: string | undefined;
  /** Its kind says so. After an error, nobody knows. */
  let isNothingLeft = false;
  let presented: PresentedDecision = decision;
  try {
    const show = async () => {
      if (isOpen) return kind?.show(askedOf(decision), { onlyLooks });
      if (
        !onlyLooks &&
        (status === "withdrawn" || status === "recorded" || status === "done")
      ) {
        return decision.context as Shown | undefined;
      }
    };
    const raw = await inTime(show(), TO_SHOW);
    const [current] = await currentAttribution(decision.userId, [
      { decision, shown: raw },
    ]);
    presented = current?.decision ?? decision;
    const now = current?.shown;
    // This fails for what isn't plain JSON. Then it can't be shown, and the
    // rest of the page can: one kind's mistake is only its own.
    if (now && isWaiting) seen = seenOf(decision, now);
    shown = now;
    isNothingLeft = kind !== undefined && isOpen && !shown;
    // Unless the owner answered at this moment.
    if (isNothingLeft && isWaiting) {
      if (onlyLooks || (await endUndecided(decision))) status = "gone";
    }
  } catch (error) {
    // Why the answer didn't work says more.
    problem ??= problemOf(error, `Showing a ${decision.kind}`);
  }
  const { saved } = decision;
  // When nobody answered, there's nothing that it could look like.
  const hasChanged =
    shown !== undefined &&
    saved !== undefined &&
    saved.answer !== "late" &&
    saved.version !== shown.version;
  const open = isWaiting ? shown : undefined;
  // Nothing is left either when the answer has worked and nobody could note
  // that. Trying again ends it as done then. But its kind would have noticed
  // that before it said that trying again won't help.
  const isHopeless = isNothingLeft && decision.problem?.isFinal === true;
  const goesOn =
    isStuck && (!(hasChanged || isHopeless) || (await canGoOn(decision)));
  return {
    ...presented,
    status,
    problem,
    shown: hasChanged ? undefined : shown,
    hasChanged,
    isUnsure: goesOn === undefined,
    seen,
    can: {
      yes:
        open !== undefined &&
        !open.blocksYes &&
        !open.choices &&
        kind?.yes !== undefined,
      choose: open?.choices !== undefined && kind?.choose !== undefined,
      no: open !== undefined && kind?.no !== undefined,
      tryAgain: goesOn === true,
      drop: isStuck,
    },
  };
}

/** As many characters of somebody's words as a list has room for. */
const MOST_TOLD = 300;

/** One that needs the owner, in a line. One that can't be shown now has only what its notification called it. */
export function toldOf(decision: LookedUp | Unreadable): Told {
  if (decision.isUnreadable) return { summary: UNREADABLE };
  const { shown, title } = decision;
  if (!shown) return { summary: `${title}. It can't be shown right now.` };
  const own = kindOf(decision)?.told?.(shown);
  if (own) return own;
  const { words, line } = shown;
  const more = words === undefined ? line : quoted(words, MOST_TOLD);
  return { summary: more ? `${shown.title}: ${more}` : shown.title };
}

/** Longer than most names. */
const NAME_CHARACTERS = 60;

/** Who asked, when that was noted: an agent by the name that it gave itself, with its address, and anybody else in Agent Tools' own words. */
export async function askerOf(
  decision: LookedUp | Unreadable,
): Promise<(Pick<Asker, "name"> & Partial<Asker>) | undefined> {
  if (decision.isUnreadable) return undefined;
  if (decision.requester) return decision.requester;
  if (!decision.askedBy) return undefined;
  const { userId, askedBy } = decision;
  if ("isOwner" in askedBy) return { name: "The owner, on their own page" };
  const asker = await readAsker(userId, askedBy);
  if (!asker || "agentId" in askedBy) return asker;
  return { name: `The machine ${quoted(asker.name, NAME_CHARACTERS)}` };
}

/** Use saved identities, never the name or address that an agent can pick. */
export async function askedByAgent(decision: Decision, agentId: string) {
  const by = decision.askedBy;
  if (by && "agentId" in by && by.agentId === agentId) return true;
  return (
    (await kindOf(decision)?.askedByAgent?.(askedOf(decision), agentId)) ??
    false
  );
}

/** With nothing to look up for one that can't be read. */
async function lookUpIfPossible(
  decision: Decision | Unreadable,
  how?: HowToLook,
): Promise<LookedUp | Unreadable> {
  return decision.isUnreadable ? decision : lookUp(decision, how);
}

/**
 * What needs the owner: it waits for an answer, or got stuck. By kind, as
 * `decision-kinds.ts` has them, and newest first in each. It has as many as
 * `countWaiting` says, so also those that can't be read.
 */
export async function listWaiting(
  userId: string,
  how?: HowToLook & { readonly kind?: string },
): Promise<(LookedUp | Unreadable)[]> {
  const kinds = kindNames().filter((kind) => !how?.kind || how.kind === kind);
  const open = await listDecisions(userId, kinds, ["waiting", "stuck"]);
  const lookedUp = await Promise.all(
    open.map((each) => lookUpIfPossible(each, how)),
  );
  return lookedUp
    .filter((each) => ["waiting", "stuck"].includes(statusOf(each)))
    .sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind));
}

/** Where its kind stands in that order. */
export const placeOfKind = ({ kind }: Pick<Decision, "kind">): number =>
  kindNames().indexOf(kind);

/** What the owner answered and isn't carried out yet, newest first. */
export async function listAnswered(
  userId: string,
): Promise<(LookedUp | Unreadable)[]> {
  const answered = await listDecisions(userId, kindNames(), ["answered"]);
  return Promise.all(answered.map((each) => lookUpIfPossible(each)));
}

/** What ended in the last day, newest first. Nobody can say how one ended that can't be read. */
export async function listOver(userId: string): Promise<PresentedDecision[]> {
  const kinds = kindNames();
  const since = new Date(Date.now() - DAY_MS);
  const [over, late] = await Promise.all([
    listDecisions(
      userId,
      kinds,
      ["done", "dropped", "late", "gone", "recorded", "withdrawn"],
      since,
    ),
    listPastDeadline(userId, kinds, since),
  ]);
  const already = new Set(over.map(({ id }) => id));
  return presentRecorded(
    userId,
    [
      ...over.filter((each) => !each.isUnreadable),
      ...late.flatMap((each) =>
        each.isUnreadable || already.has(each.id)
          ? []
          : [
              {
                ...each,
                status: "late" as const,
                changedAt: each.endsAt ?? each.changedAt,
              },
            ],
      ),
    ].sort((a, b) => Number(b.changedAt) - Number(a.changedAt)),
  );
}

/** Recorded updates can be read without looking up or changing an open decision. */
export async function listRecorded(
  userId: string,
  kinds: string[],
  most: number,
  status: "recorded" | "done" | "withdrawn" = "recorded",
) {
  const rows = await listDecisions(userId, kinds, [status], undefined, most);
  return presentRecorded(
    userId,
    rows.filter((each) => !each.isUnreadable),
  );
}

export async function findRecorded(
  userId: string,
  id: string,
  kinds: string[],
  status: "recorded" | "done" | "withdrawn" = "recorded",
) {
  const row = await readIfPossible(userId, id);
  if (
    row &&
    !row.isUnreadable &&
    row.status === status &&
    kinds.includes(row.kind)
  )
    return (await presentRecorded(userId, [row]))[0];
}

/** How many need the owner. An answer that's still tried again doesn't. */
export const countWaiting = (userId: string): Promise<number> =>
  countOpen(userId, kindNames(), new Date());

/** One of a kind that this version knows, open or over. */
export async function findDecision(
  userId: string,
  id: string,
  how?: HowToLook,
): Promise<LookedUp | Unreadable | undefined> {
  const decision = await readIfPossible(userId, id);
  return decision && kindOf(decision)
    ? lookUpIfPossible(decision, how)
    : undefined;
}

/** What its notification called it, for the page's own title. Looks nothing up, so nobody waits for that. */
export async function findTitle(
  userId: string,
  id: string,
): Promise<string | undefined> {
  const decision = await readIfPossible(userId, id);
  if (!decision || !kindOf(decision)) return undefined;
  if (decision.isUnreadable) return UNREADABLE;
  return (await presentRecorded(userId, [decision]))[0]?.title;
}

/** The kind of one decision, without looking up its current contents. */
export async function findKind(userId: string, id: string) {
  return (await readIfPossible(userId, id))?.kind;
}
