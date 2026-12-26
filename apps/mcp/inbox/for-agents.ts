import { type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { exactCall, inputsOf } from "../approvals/exact-call";
import { actionOf, findWaiting, isLate } from "../approvals/look";
import { findToolIn } from "../calls/run-tool";
import {
  askerOf,
  findDecision,
  type LookedUp,
  toldOf,
  type Unreadable,
} from "../decisions/look";
import { quoted } from "../notify/quoted";
import { pathOfSpec } from "../repo-texts/address";
import type { Listed } from "../repo-texts/read";
import { listUnaccepted, openUnaccepted } from "../repo-texts/unaccepted";
import { ownAddress } from "../server/own-address";
import { lengthOf } from "../server/time";
import { titleOf } from "../services/words";
import { toolboxes } from "../toolboxes";
import { listWaiting, type Request } from "./list";

/**
 * What an agent reads of Approvals, once the owner lets it. It has other
 * agents' words that nobody approved, and that's what the owner allows with it.
 * It only looks, and saves nothing about what waits: `LOOKS` is in every call
 * that would. Nothing here may import what answers something: a test and
 * `may-import.json` hold that, because the owner alone answers.
 */

/** As many characters of a call as a list has room for. */
const MOST_ACTION = 300;

const LOOKS = { onlyLooks: true } as const;

/** Who asks. Only an agent or a place on GitHub has an address, and picked its own name. A name without one is in Agent Tools' own words. */
interface Asker {
  readonly name: string;
  readonly address?: string;
}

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

function requestItem(request: Request, tool: Tool | undefined): Item {
  const { id, agentName, agentReturnsTo, createdAt, expiresAt } = request;
  const title = titleOf(request.service, request.tool);
  const action = actionOf(request, tool) ?? (tool && inputsOf(request, tool));
  return {
    ...{ id, kind: "tool-call", state: "waiting" },
    askedBy: [{ name: agentName, address: agentReturnsTo }],
    summary: action ? `${title}: ${quoted(action, MOST_ACTION)}` : title,
    ...waitingSince(createdAt),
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
        ? askers.map(({ name, returnsTo }) => ({ name, address: returnsTo }))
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

function specItem(spec: Listed): Item {
  const { place, title, repo, path, mark = "changed", by, changedAt } = spec;
  return {
    ...{ id: place, kind: "spec-to-accept", state: "waiting" },
    askedBy: [
      {
        name: by ?? "Whoever pushed it",
        address: `https://github.com/${repo.name}`,
      },
    ],
    summary: `${ACCEPT[mark]}: ${quoted(title, MOST_ACTION)}, ${quoted(path, MOST_ACTION)} in ${repo.name}`,
    ...waitingSince(changedAt),
    link: `${ownAddress()}${pathOfSpec(spec)}`,
  };
}

/**
 * All that waits for the owner, in the order of their page, and then the specs
 * that they haven't accepted. `after` is the last one that the caller has: the
 * place of a number would move as soon as something new comes in on top.
 */
export async function listPending(
  userId: string,
  { limit, after }: { readonly limit: number; readonly after?: string },
) {
  // First, because a suggestion is compared with the copy that this brings up to date.
  const { specs, note } = await listUnaccepted(userId);
  const inbox = await listWaiting(userId, LOOKS);
  const waiting = await Promise.all(
    inbox.map((each) => {
      if ("decision" in each) return decisionItem(each.decision);
      const { request } = each;
      if (isLate(request)) return [];
      return requestItem(request, findToolIn(toolboxes, request.tool)?.tool);
    }),
  );
  const all = [...waiting.flat(), ...specs.map(specItem)];
  const from =
    after === undefined ? 0 : all.findIndex(({ id }) => id === after) + 1;
  if (after !== undefined && from === 0) {
    throw new ToolError(
      "not_found",
      "What after names doesn't wait any more, so nobody can say what comes next. Start again without after.",
    );
  }
  const pending = all.slice(from, from + limit);
  const hasMore = from + limit < all.length;
  return {
    ...{ pending, total: all.length, hasMore },
    ...(hasMore && { next: pending.at(-1)?.id }),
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
        ...(from && { from: { name: from.name, address: from.returnsTo } }),
      })),
    }),
    ...(details !== undefined && { details }),
    ...(problem && { problem: problem.text }),
  };
}

const NOT_SHOWN =
  "One of its texts can't be read here: it's too long, or it isn't text. Look at the file in its repo.";

async function specInFull(userId: string, place: string) {
  const spec = await openUnaccepted(userId, place);
  if (!spec) return undefined;
  const { repo, path, mark, text, approved } = spec;
  const isMissing =
    (mark !== "deleted" && text === undefined) ||
    (mark !== "new" && approved === undefined);
  return {
    ...specItem(spec),
    spec: {
      ...{ repo: repo.name, path, is: mark },
      ...{ approvedText: approved, notApprovedText: text },
      ...(isMissing && { note: NOT_SHOWN }),
    },
  };
}

async function inFull(userId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return specInFull(userId, id);
  const found = await findWaiting(userId, id);
  if (found) {
    const { request, tool } = found;
    return { ...requestItem(request, tool), call: exactCall(request, tool) };
  }
  const decision = await findDecision(userId, id, LOOKS);
  return decision && ["waiting", "stuck"].includes(decision.status)
    ? { ...(await decisionItem(decision)), ...decisionInFull(decision) }
    : undefined;
}

/** One of them with all of its words. */
export async function getApproval(userId: string, id: string) {
  const approval = await inFull(userId, id);
  if (approval) return { approval };
  throw new ToolError(
    "not_found",
    "Nothing with this ID waits for the owner. They may have answered it, or its time was over. approvals_list_pending says what waits now.",
  );
}
