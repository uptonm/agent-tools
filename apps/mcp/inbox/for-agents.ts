import { type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isStopped, mayCall } from "../access/may-call";
import { REQUEST_ACCESS } from "../access/requested";
import {
  DELEGATED_ANSWER_TOOL,
  GET_APPROVAL_TOOL,
} from "../approvals/delegation";
import { maySeeApprovalPreview } from "../approvals/describe-access";
import {
  type Description,
  describeSavedCall,
  isForOwnerFirst,
} from "../approvals/describe-call";
import { exactCall, inputsOf } from "../approvals/exact-call";
import { actionOf, findWaiting, isLate } from "../approvals/look";
import { findShownTool, titleShown } from "../calls/run-tool";
import { pictureLink } from "../db/agent-profiles";
import { findAgent } from "../db/agents";
import { listEnded } from "../db/approvals";
import { digestOf } from "../db/sealed-values";
import { isCliPlace } from "../db/sign-ins";
import {
  askerOf,
  delegatedChoices,
  findDecision,
  type LookedUp,
  listOver,
  placeOfKind,
  toldOf,
  type Unreadable,
} from "../decisions/look";
import { quoted } from "../notify/quoted";
import { QUEUE_CONTROLS } from "../queue/tool-names";
import { pathOfSpec } from "../repo-texts/address";
import type { Listed, Opened } from "../repo-texts/read";
import {
  listUnaccepted,
  openUnaccepted,
  readUnaccepted,
} from "../repo-texts/unaccepted";
import { attempt } from "../server/attempt";
import { ownAddress } from "../server/own-address";
import { lengthOf } from "../server/time";
import { beginningOf, changeInShort } from "../texts/in-short";
import { listWaiting, type Request } from "./list";
import { inOrder, nameOfPlace, type Place, placeFor, placeIn } from "./place";
import { retiredCall, retiredDecision, retirement } from "./terminal";

/**
 * What an agent reads of Approvals, once the owner lets it. It has other
 * agents' words that nobody approved, and that's what the owner allows with it.
 * It only looks, and saves nothing about what waits: `LOOKS` is in every call
 * that would. The answer tool uses the same detail and revision.
 */

/** As many characters of a call as a list has room for. */
const MOST_ACTION = 300;

const LOOKS = { onlyLooks: true } as const;

/** Who asks. Only an agent or a place on GitHub has an address, and picked its own name. A name without one is in Agent Tools' own words. */
interface Asker {
  readonly name: string;
  readonly address?: string;
  readonly pictureUrl?: string;
  /** Instead of an address, for one that signed in from a machine: nobody proved it. */
  readonly saysItIs?: string;
}

/** An agent as the owner's page shows it: by its address, or by what it says about itself. */
const agentAt = (
  name: string,
  returnsTo: string,
  picture?: string | null,
  agentId?: string,
): Asker => {
  const pictureUrl = pictureLink(agentId, picture);
  return {
    name,
    ...(isCliPlace(returnsTo)
      ? { saysItIs: returnsTo }
      : { address: returnsTo }),
    ...(pictureUrl && { pictureUrl }),
  };
};

interface Item {
  readonly id: string;
  readonly kind: string;
  readonly state: "waiting" | "stuck";
  readonly askedBy: readonly Asker[];
  readonly summary: string;
  readonly since: string | undefined;
  readonly waitingFor: string | undefined;
  readonly endsAt?: string;
  readonly link: string;
}

const waitingSince = (since: Date | null) => ({
  since: since?.toISOString(),
  waitingFor: since ? lengthOf(Date.now() - since.getTime()) : undefined,
});

const pageOf = (id: string) => `${ownAddress()}/approvals/${id}`;

/** What a call would do, and with which inputs: an action such as "update issue ENG-18" doesn't say what changes. */
async function callInShort(request: Request, tool: Tool | undefined) {
  const { service, tool: name } = request;
  const title = (await titleShown(service, name)) ?? name;
  const action = actionOf(request, tool);
  // All of them are there, however long the line gets by that.
  const inputs = tool && inputsOf(request, tool);
  const given = inputs && quoted(inputs, Number.POSITIVE_INFINITY);
  if (!action) return given ? `${title}: ${given}` : title;
  const does = `${title}: ${quoted(action, MOST_ACTION)}`;
  return given ? `${does} With: ${given}` : does;
}

async function requestItem(
  request: Request,
  tool: Tool | undefined,
): Promise<Item> {
  const {
    id,
    agentId,
    agentName,
    agentReturnsTo,
    agentPicture,
    createdAt,
    expiresAt,
  } = request;
  const call = await callInShort(request, tool);
  const agent = agentAt(agentName, agentReturnsTo, agentPicture, agentId);
  // Then the owner decides about the service's question, and not only about the call.
  const { question, changedAt } = request;
  const asks =
    question && quoted(`${question.title} ${question.message}`, MOST_ACTION);
  return {
    ...{
      id,
      kind: request.tool === REQUEST_ACCESS ? "access-request" : "tool-call",
      state: "waiting",
    },
    askedBy: question ? [{ name: question.from }, agent] : [agent],
    summary: question ? `${question.from} asks: ${asks} About: ${call}` : call,
    ...waitingSince(question ? changedAt : createdAt),
    endsAt: expiresAt.toISOString(),
    link: pageOf(id),
  };
}

async function decisionItem(decision: LookedUp | Unreadable): Promise<Item> {
  const { id, kind, status, createdAt, endsAt } = decision;
  const { summary, by = "Agent Tools" } = toldOf(decision);
  const { from, choices = [] } =
    (decision.isUnreadable ? undefined : decision.shown) ?? {};
  // Several agents can want something else for the same paragraph, and one can offer all the answers of a question.
  const agents = from ? [from] : choices.flatMap(({ from = [] }) => from);
  const asked = agents.length > 0 ? undefined : await askerOf(decision);
  const askers = asked ? [asked] : agents;
  return {
    ...{ id, kind, state: status === "stuck" ? "stuck" : "waiting" },
    askedBy:
      askers.length > 0
        ? askers.map(({ name, returnsTo, picture, agentId }) =>
            returnsTo === undefined
              ? { name }
              : agentAt(name, returnsTo, picture, agentId),
          )
        : [{ name: by }],
    summary,
    ...waitingSince(createdAt),
    ...(endsAt && { endsAt: endsAt.toISOString() }),
    link: pageOf(id),
  };
}

const ACCEPT = {
  new: "Accept a new spec",
  changed: "Accept a change to a spec",
  deleted: "Accept that a spec was deleted",
} as const;

const NO_TEXT = "Its text can't be shown here.";

/** A spec's ID has its path in it. In plain signs, so that it stays the same one where hidden characters are written out. */
const idOf = (place: string) =>
  place.replaceAll(/[^!-~]|%/gu, encodeURIComponent);

function placeOf(id: string): string | undefined {
  try {
    return decodeURIComponent(id);
  } catch {
    return undefined;
  }
}

/** What's different in it, in a line. */
function specInShort(
  { mark }: Listed,
  { text, approved }: Pick<Opened, "text" | "approved">,
): string {
  if (mark === "new") return text ? `It begins: ${beginningOf(text)}` : NO_TEXT;
  if (mark === "deleted") {
    return approved ? `It began: ${beginningOf(approved)}` : NO_TEXT;
  }
  return text === undefined || approved === undefined
    ? NO_TEXT
    : changeInShort(approved, text);
}

function specItem(
  spec: Listed,
  texts: Pick<Opened, "text" | "approved"> = {
    text: undefined,
    approved: undefined,
  },
): Item {
  const { place, title, repo, path, mark = "changed", by, changedAt } = spec;
  return {
    ...{ id: idOf(place), kind: "spec-to-accept", state: "waiting" },
    askedBy: [
      {
        name: by ?? "Whoever pushed it",
        address: `https://github.com/${repo.name}`,
      },
    ],
    summary: `${ACCEPT[mark]}: ${quoted(title, MOST_ACTION)}, ${quoted(path, MOST_ACTION)} in ${repo.name}. ${specInShort(spec, texts)}`,
    ...waitingSince(changedAt),
    link: `${ownAddress()}${pathOfSpec(spec)}`,
  };
}

/** A list grant alone must never reveal changes to detail-only data. */
async function watchAccess(userId: string, agentId?: string) {
  const caller = agentId && (await findAgent(userId, agentId));
  const detail = await findShownTool(GET_APPROVAL_TOOL);
  if (
    !caller ||
    isStopped(caller) ||
    !detail ||
    mayCall(caller, detail.toolbox, detail.tool) !== "run"
  )
    throw new ToolError(
      "not_allowed",
      "Watching versions requires an agent with approvals_get_approval on Allow.",
    );
  return {
    agentId: caller.agentId,
    preview: await maySeeApprovalPreview(userId, agentId),
  };
}

interface Row {
  readonly place: Place;
  readonly decision?: LookedUp | Unreadable;
  readonly request?: Request;
  readonly item: () => Item | Promise<Item>;
}

/**
 * All that waits for the owner, in the order of their page, and then the specs
 * that they haven't accepted. `after` is the place where the page before ended.
 * `without` leaves out the request and proposals to answer it. Approving a
 * snapshot of the list must not change that snapshot by itself.
 */
export async function listPending(
  userId: string,
  {
    limit,
    after,
    without,
    history,
    known,
    agentId,
  }: {
    readonly limit: number;
    readonly after?: string | undefined;
    readonly without?: string | undefined;
    readonly known?: string | undefined;
    readonly agentId?: string | undefined;
    readonly history?: boolean | undefined;
  },
) {
  const watcher =
    known === undefined ? undefined : await watchAccess(userId, agentId);
  if (history && watcher)
    throw new ToolError(
      "invalid_input",
      "Use known only for pending approvals.",
    );
  if (history) {
    const [calls, decisions] = await Promise.all([
      listEnded(userId),
      listOver(userId),
    ]);
    const rows = [...calls, ...decisions]
      .flatMap((row) => {
        const outcome = "tool" in row ? retiredCall(row) : retiredDecision(row);
        return outcome
          ? [
              {
                place: placeFor(3, 0, { id: row.id, at: row.changedAt }),
                item: { id: row.id, ...outcome, link: pageOf(row.id) },
              },
            ]
          : [];
      })
      .sort((a, b) => inOrder(a.place, b.place));
    const start = after === undefined ? undefined : placeIn(after);
    const remaining = start
      ? rows.filter(({ place }) => inOrder(place, start) > 0)
      : rows;
    const page = remaining.slice(0, limit);
    const last = page.at(-1);
    return {
      pending: [],
      decided: page.map(({ item }) => item),
      total: rows.length,
      hasMore: remaining.length > limit,
      ...(last &&
        remaining.length > limit && { next: nameOfPlace(last.place) }),
    };
  }
  // First, because a suggestion is compared with the copy that this brings up to date.
  const { specs, note } = await listUnaccepted(userId);
  const inbox = await listWaiting(userId, LOOKS);
  const waiting = inbox.flatMap((each): Row[] => {
    if ("decision" in each) {
      const { decision } = each;
      const { id, createdAt: at } = decision;
      const place = placeFor(1, placeOfKind(decision), { id, at });
      return [{ place, decision, item: () => decisionItem(decision) }];
    }
    const { request } = each;
    const { id, createdAt: at } = request;
    const target: unknown = Object(request.input).id;
    const answersIt =
      without !== undefined &&
      request.tool === DELEGATED_ANSWER_TOOL &&
      typeof target === "string" &&
      target.toLowerCase() === without;
    if (isLate(request) || id === without || answersIt) return [];
    const place = placeFor(0, 0, { id, at });
    const item = async () =>
      requestItem(request, (await findShownTool(request.tool))?.tool);
    return [{ place, request, item }];
  });
  const listed = new Map(
    specs.map((spec) => [
      placeFor(2, 0, { id: spec.place, at: spec.changedAt }),
      spec,
    ]),
  );
  const all = [
    ...waiting,
    ...[...listed].map(([place, spec]) => ({ place, spec })),
  ].toSorted((one, other) => inOrder(one.place, other.place));
  const start = after === undefined ? undefined : placeIn(after);
  const rest = start
    ? all.filter(({ place }) => inOrder(place, start) > 0)
    : all;
  const page = rest.slice(0, limit);
  const hasMore = rest.length > limit;
  const last = page.at(-1);
  // Only of those that are on this page.
  const texts = await readUnaccepted(
    userId,
    page.flatMap((row) => ("spec" in row ? [row.spec] : [])),
  );
  const reviewed = new Set(known?.split(","));
  const pending = await Promise.all(
    page.map(
      async (
        row,
      ): Promise<
        | Item
        | {
            id: string;
            kind: string;
            version: string;
            changed: boolean;
            summary?: never;
          }
      > => {
        const item =
          "spec" in row
            ? specItem(row.spec, texts.get(row.spec))
            : await row.item();
        if (!watcher) return item;
        const { waitingFor: _, ...stable } = item;
        let evidence: unknown;
        let volatile = false;
        if ("spec" in row) {
          const { blob, approvedBlob, changedIn } = row.spec;
          evidence = [blob, approvedBlob, changedIn, texts.get(row.spec)];
        } else if (row.decision) {
          const decision = row.decision;
          volatile = !!decision.isUnreadable;
          evidence = decision.isUnreadable
            ? null
            : [
                decision.seen,
                decisionInFull(decision),
                delegatedChoices(decision),
              ];
        } else if (row.request) {
          const request = row.request;
          const found = await findShownTool(request.tool);
          // External previews and nested owner-only answers have no durable
          // revision. Never run those side reads just to build the list.
          volatile =
            !found ||
            (watcher.preview &&
              (found.tool.hasPreview ||
                isForOwnerFirst(found) ||
                ("runsOn" in found.toolbox &&
                  found.toolbox.runsOn === "home-box")));
          evidence = [
            request.revision,
            request.question,
            found && exactCall(request, found.tool),
          ];
        }
        const version = digestOf(
          "approval-watch",
          userId,
          watcher.agentId,
          JSON.stringify([watcher.preview, stable, evidence]),
        );
        return {
          id: item.id,
          kind: item.kind,
          version,
          changed: volatile || !reviewed.has(version),
        };
      },
    ),
  );
  return {
    ...{ pending, total: all.length, hasMore },
    ...(hasMore && { next: last && nameOfPlace(last.place) }),
    ...(note && { note: `About the specs: ${note}` }),
  };
}

/** What the owner is shown of a decision, without what only their page needs to answer it. */
function decisionInFull(decision: LookedUp | Unreadable) {
  if (decision.isUnreadable) return {};
  const { shown, problem } = decision;
  const { words, choices, details } = shown ?? {};
  return {
    ...(words !== undefined && { words }),
    ...(choices && {
      choices: choices.map(({ value, label, words, from }) => ({
        ...{ id: value, label, words },
        ...(from && {
          from: agentAt(from.name, from.returnsTo, from.picture, from.agentId),
        }),
      })),
    }),
    ...(details !== undefined && { details }),
    ...(problem && { problem: problem.text }),
  };
}

const NOT_SHOWN =
  "One of its texts can't be read here: it's too long, or it isn't text. Look at the file in its repo.";

async function specInFull(userId: string, id: string) {
  const place = placeOf(id);
  const spec = place && (await openUnaccepted(userId, place));
  if (!spec) return undefined;
  const { repo, path, mark, text, approved } = spec;
  const isMissing =
    (mark !== "deleted" && text === undefined) ||
    (mark !== "new" && approved === undefined);
  const approval = {
    ...specItem(spec, spec),
    spec: {
      ...{ repo: repo.name, path, is: mark },
      ...{ approvedText: approved, notApprovedText: text },
      ...(isMissing && { note: NOT_SHOWN }),
    },
  };
  return {
    source: "spec" as const,
    spec,
    approval,
    revision: isMissing
      ? undefined
      : JSON.stringify([spec.blob, spec.approvedBlob, spec.changedIn]),
  };
}

async function inFull(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return specInFull(userId, id);
  const found = await findWaiting(userId, id);
  if (found) {
    const { request, tool, allowed } = found;
    const { question } = request;
    return {
      source: "call" as const,
      request,
      allowed,
      revision: request.revision,
      approval: {
        ...(await requestItem(request, tool)),
        call: exactCall(request, tool),
        ...(question && {
          serviceChoices: question.choices.map(
            ({ value, label, isNo, isLasting }) => ({
              id: value,
              label,
              isNo,
              isLasting,
            }),
          ),
        }),
      },
    };
  }
  const decision = await findDecision(userId, id, LOOKS);
  return decision && ["waiting", "stuck"].includes(decision.status)
    ? {
        source: "decision" as const,
        decision,
        revision: decision.isUnreadable ? undefined : decision.seen,
        approval: {
          ...(await decisionItem(decision)),
          ...decisionInFull(decision),
          ...(!decision.isUnreadable &&
            decision.status === "waiting" && {
              offered: delegatedChoices(decision),
            }),
        },
      }
    : undefined;
}

/** The same item and version for a read and for an answer. Time elapsed doesn't change it. */
export async function approvalToAnswer(userId: string, id: string) {
  const found = await inFull(userId, id);
  if (!found) return undefined;
  const { waitingFor: _, ...exact } = found.approval;
  const seen =
    found.revision === undefined
      ? undefined
      : digestOf(
          "delegated-approval",
          userId,
          found.revision,
          JSON.stringify(exact),
        );
  return { ...found, exact, seen };
}

export type ToolApproval = Extract<
  NonNullable<Awaited<ReturnType<typeof approvalToAnswer>>>,
  { source: "call" }
>;

/** Wrap the owner's proof without sending its hash of the unredacted input. */
export function describedApproval(
  found: ToolApproval,
  description: Description,
) {
  const { seen: ownerSaw, ...shown } = description;
  const { aboutLasting } = found.request.question ?? {};
  return {
    shown: { ...shown, ...(aboutLasting && { aboutLasting }) },
    seen: digestOf("delegated-call", found.seen ?? null, ownerSaw),
  };
}

export async function describeApproval(found: ToolApproval, depth = 0) {
  return describedApproval(
    found,
    await describeSavedCall(found.request, found.allowed, depth),
  );
}

/** One of them with all of its words. A preview can itself be an Approvals read on Ask. */
export async function getApproval(
  userId: string,
  id: string,
  agentId?: string,
  depth = 0,
) {
  const found = await approvalToAnswer(userId, id);
  if (!found) {
    const ended =
      z.uuid().safeParse(id).success && (await retirement(userId, id));
    if (ended) return { approval: { id, ...ended, link: pageOf(id) } };
    throw new ToolError(
      "not_found",
      "Nothing with this ID waits for the owner. They may have answered it, or its time was over. approvals_list_pending says what waits now.",
    );
  }
  const { approval, seen } = found;
  if (found.source === "call" && QUEUE_CONTROLS.includes(found.request.tool))
    return {
      approval: {
        ...approval,
        previewProblem: "Only the owner can decide a queue control request.",
      },
    };
  if (found.source === "call" && found.request.tool === REQUEST_ACCESS)
    return {
      approval: {
        ...approval,
        previewProblem: "Only the owner can grant or deny ongoing access.",
      },
    };
  if (
    found.source !== "call" ||
    !(await maySeeApprovalPreview(userId, agentId))
  ) {
    return { approval: { ...approval, ...(seen && { seen }) } };
  }
  const seenToDeny = seen;
  if (found.request.tool === DELEGATED_ANSWER_TOOL) {
    return {
      approval: {
        ...approval,
        seenToDeny,
        previewProblem:
          "Only the owner can decide a request to answer approvals.",
      },
    };
  }
  if (depth >= 5) {
    return {
      approval: {
        ...approval,
        seenToDeny,
        previewProblem:
          "This call depends on too many other previews to show here.",
      },
    };
  }
  let described: ReturnType<typeof describedApproval> | undefined;
  const looked = await attempt(async () => {
    described = await describeApproval(found, depth + 1);
  }, found.request.tool);
  if (!looked.ok) {
    const problem = looked.error.message.split(/\r?\n/u, 1)[0];
    return { approval: { ...approval, seenToDeny, previewProblem: problem } };
  }
  return {
    approval: {
      ...approval,
      ...described?.shown,
      seenToDeny,
      seen: described?.seen,
    },
  };
}
