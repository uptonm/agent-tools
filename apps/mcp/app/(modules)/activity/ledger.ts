import {
  nameOf,
  parseItemRef,
  parseRepo,
} from "../../../../../packages/github/refs";
import { type FoundTool, findShownTool } from "../../../calls/run-tool";
import type { listCalls } from "../../../db/activity";
import type { DelegatedAnswer } from "../../../db/approval-answers";
import { dayOf, shortDayOf } from "../../../server/time";
import { deedOf } from "../../../services/words";
import { type View, views } from "./selection";

export type Call = Awaited<ReturnType<typeof listCalls>>[number];
export type Outcome = keyof typeof verdict;

export const OPEN_WINDOW = 5 * 60_000;
export const BURST_WINDOW = 15 * 60_000;
const DAY = 24 * 60 * 60_000;

export function outcomeOf(call: Call, now: number): Outcome {
  if (call.errorCode === "unfinished") {
    return now - +call.createdAt < OPEN_WINDOW ? "running" : "open";
  }
  if (call.errorCode === "confirmation_required") return "preview";
  if (call.errorCode === "approval_required") {
    switch (call.approval) {
      case "waiting":
        return "waiting";
      case "running":
        return "running";
      case "unknown":
        return "open";
      case "done":
        return "approved";
      case "denied":
      case "expired":
      case "cancelled":
        return call.approval;
      default:
        return "requested";
    }
  }
  return call.errorCode || call.errorMessage !== null ? "failed" : "done";
}

export const verdict = {
  running: "Running",
  open: "No end yet",
  waiting: "Needs approval",
  approved: "Approved",
  requested: "Approval requested",
  denied: "Denied",
  expired: "Expired",
  cancelled: "Cancelled",
  failed: "Failed",
  preview: "Previewed",
  done: "Succeeded",
} as const;

export function attentionTo(outcome: Outcome) {
  if (outcome === "running" || outcome === "open") return "open";
  if (outcome === "waiting" || outcome === "failed") return outcome;
}

export const isAnswered = (call: Call) =>
  call.approval === "done" ||
  call.approval === "running" ||
  call.approval === "unknown" ||
  call.approval === "denied";

export function actorOf(call: Call) {
  return call.agentId ?? call.machineId ?? "unknown";
}

export function recordedInputs(call: Call): [string, unknown][] {
  if (
    !call.input ||
    typeof call.input !== "object" ||
    Array.isArray(call.input)
  )
    return call.input === null ? [] : [["input", call.input]];
  return Object.entries(call.input).filter(([name]) => name !== "confirm");
}

export function pullRequestOf(call: Call) {
  const { pr, repo } = Object(call.input);
  if (
    !call.tool.startsWith("github_") ||
    (typeof pr !== "string" && typeof pr !== "number")
  )
    return;
  try {
    const ref = parseItemRef(String(pr), "pull", () =>
      parseRepo(typeof repo === "string" ? repo : ""),
    );
    return { repo: nameOf(ref.repo), number: ref.number };
  } catch {
    // The log can contain a refused call or a call using a default repo.
  }
}

function referenceOf(call: Call) {
  if (call.task) return call.task;
  const issue = Object(call.input).issue;
  if (typeof issue === "string" && /^[A-Z][A-Z0-9]{0,15}-\d{1,12}$/.test(issue))
    return issue;
}

export function operationOf(
  call: Call,
  found?: FoundTool,
  answered?: DelegatedAnswer,
) {
  if (answered) return { verb: "answer", past: "answered", what: "for you" };
  if (!found) return { verb: "call", past: "called", what: "an unknown tool" };
  if (found.tool.fromApi)
    return { verb: "call", past: "called", what: found.tool.title };
  return deedOf(found.toolbox.service, call.tool);
}

export async function ledgerOf(
  calls: Call[],
  answers: ReadonlyMap<string, DelegatedAnswer>,
  now: number,
) {
  const tools = new Map(
    [...new Set(calls.map(({ tool }) => tool))].map((name) => [
      name,
      findShownTool(name),
    ]),
  );
  return Promise.all(
    calls.map(async (call) => {
      const found = await tools.get(call.tool);
      const answered = answers.get(call.id);
      const delegated = call.delegatedActivityId
        ? answers.get(call.delegatedActivityId)
        : undefined;
      const { toolbox } = found ?? {};
      const read = found?.tool.effect === "read";
      const operation = operationOf(call, found, answered);
      const outcome = outcomeOf(call, now);
      const reference = referenceOf(call);
      const input = Object(call.input);
      const target = [
        input.repo,
        input.project,
        input.zone,
        input.repository,
      ].find((value): value is string => typeof value === "string" && !!value);
      return {
        call,
        found,
        answered,
        delegated,
        read,
        operation,
        outcome,
        reference,
        target,
        actor: actorOf(call),
        actorName:
          answered?.agentName ?? call.agent ?? call.machine ?? "Unknown caller",
        connector: toolbox?.service ?? "unknown",
        connectorName: toolbox?.label ?? "Unknown tool",
      };
    }),
  );
}

export type Entry = Awaited<ReturnType<typeof ledgerOf>>[number];

const sortableInputs = (call: Call) =>
  JSON.stringify(recordedInputs(call).sort(([a], [b]) => a.localeCompare(b)));

function burstKey(entry: Entry) {
  const { call } = entry;
  return JSON.stringify([
    entry.actor,
    call.tool,
    call.via,
    call.taskIssueId,
    call.model,
    sortableInputs(call),
  ]);
}

export function burstEligible(entry: Entry) {
  return entry.read && entry.outcome === "done" && !entry.call.approvalId;
}

/** A burst keeps the newest position. Exceptions always have their own row. */
export function groupDay(entries: Entry[]) {
  const rows: Entry[][] = [];
  const latest = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (burstEligible(entry)) {
      const key = burstKey(entry);
      const group = latest.get(key);
      const first = group?.[0];
      if (
        group &&
        first &&
        +first.call.createdAt - +entry.call.createdAt <= BURST_WINDOW
      ) {
        group.push(entry);
        continue;
      }
      const next = [entry];
      latest.set(key, next);
      rows.push(next);
    } else {
      rows.push([entry]);
    }
  }
  return rows;
}

/** Keep day identity separate from how the owner's calendar displays it. */
export function daysOf(entries: Entry[], timeZone: string, now: number) {
  const today = dayOf(new Date(now), timeZone);
  // Step back a calendar day in the owner's zone, even across an offset change.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(now);
  const part = (type: string) =>
    Number(parts.find((item) => item.type === type)?.value);
  const yesterday = dayOf(
    new Date(Date.UTC(part("year"), part("month") - 1, part("day")) - DAY),
  );
  return [
    ...Map.groupBy(entries, ({ call }) => dayOf(call.createdAt, timeZone)),
  ].map(([day, calls]) => ({
    day,
    title:
      day === today
        ? "Today"
        : day === yesterday
          ? "Yesterday"
          : shortDayOf(calls[0]?.call.createdAt ?? new Date(now), timeZone),
    calls,
  }));
}

export function totalsOf(entries: Entry[]) {
  const requests = new Map<string, Call>();
  const attention: Entry[] = [];
  const seenRequests = new Set<string>();
  let reads = 0;
  let failed = 0;
  let waiting = 0;
  let open = 0;
  for (const entry of entries) {
    const { call, outcome } = entry;
    if (entry.read) reads++;
    if (call.approvalId) requests.set(call.approvalId, call);
    const kind = attentionTo(outcome);
    if (!kind) continue;
    if (call.approvalId && call.errorCode === "approval_required") {
      if (seenRequests.has(call.approvalId)) continue;
      seenRequests.add(call.approvalId);
    }
    attention.push(entry);
    if (kind === "failed") failed++;
    if (kind === "waiting") waiting++;
    if (kind === "open") open++;
  }
  const approvals = [...requests.values()];
  return {
    reads,
    writes: entries.length - reads,
    requests: approvals.length,
    answered: approvals.filter(isAnswered).length,
    denied: approvals.filter((call) => call.approval === "denied").length,
    failed,
    waiting,
    open,
    attention,
  };
}

/** Each tab says how many rows it opens, so it agrees with the days below it. */
export function viewCounts(entries: Entry[]) {
  return Object.fromEntries(
    views.map(({ id }) => [
      id,
      entries.filter((entry) => matchesView(entry, id)).length,
    ]),
  ) as Record<View, number>;
}

export function matchesView(entry: Entry, view: View | undefined) {
  switch (view) {
    case "writes":
      return !entry.read;
    case "approvals":
      return entry.call.approvalId !== null;
    case "failed":
      return entry.outcome === "failed";
    case "open":
      return attentionTo(entry.outcome) === "open";
    default:
      return true;
  }
}

export function searchEntries(entries: Entry[], q = "") {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  return entries.filter((entry) => {
    const { call, operation } = entry;
    const pull = pullRequestOf(call);
    const text = [
      entry.actorName,
      entry.connectorName,
      entry.reference,
      entry.target,
      call.tool,
      call.model,
      pull?.repo,
      operation.verb,
      operation.past,
      operation.what,
      verdict[entry.outcome],
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) =>
      /^#\d+$/.test(word)
        ? pull !== undefined && word === `#${pull.number}`
        : text.includes(word),
    );
  });
}

export function breakdown(entries: Entry[], key: "actor" | "connector") {
  return [...Map.groupBy(entries, (entry) => entry[key])].sort(
    ([, a], [, b]) => b.length - a.length,
  );
}
