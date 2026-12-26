import { createHash } from "node:crypto";
import type { Tool } from "@agent-tools/internal";
import type {
  ApiCall,
  ApiConfig,
  ApiRead,
  ApiRoute,
} from "@agent-tools/internal/api";
import {
  classify,
  firstWord,
  knownWord,
  namesKey,
  reads,
  routeKey,
  routeShape,
  runsFreeText,
  safeRead,
} from "./classify";
import { readDescription } from "./read";
import type { Operation } from "./read/openapi";

export interface Description {
  readonly url: string;
  readonly version: string;
  readonly date: string;
  readonly hash: string;
  readonly update: number;
}

export interface Previous {
  readonly reviews: Readonly<Record<string, CallReview>>;
  readonly names: Readonly<Record<string, string>>;
  readonly description: Description;
}

interface CallReview {
  readonly since: number;
  readonly policy: string;
  readonly leavesOut?: ApiCall["leavesOut"];
  readonly secretInputs?: readonly (Pick<
    ApiCall["inputs"][number],
    "at" | "name"
  > &
    Partial<Pick<ApiCall["inputs"][number], "secret" | "secretPaths">>)[];
}

export const hashOf = (text: string) =>
  createHash("sha256").update(text).digest("hex");

function nameFor(service: string, op: Operation, taken: Set<string>) {
  const base = `${service}_api_${op.id
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+$/, "")}`;
  const name =
    base.length > 100 || taken.has(base)
      ? `${base.slice(0, 91)}_${hashOf(routeKey(op)).slice(0, 8)}`
      : base;
  if (taken.has(name)) throw new Error(`API name is already used: ${name}`);
  taken.add(name);
  return name;
}

/** The parts that invalidate an approval whenever they change. */
const policyOf = ({
  effect,
  careful,
  group,
  needs,
  alternatives,
  inputs,
  headers,
}: ApiCall) =>
  hashOf(
    JSON.stringify([
      effect,
      careful,
      group,
      needs,
      alternatives,
      inputs
        .map(
          ({ name, at, type, allowColonBeforeVerb }) =>
            `${at}:${name}:${type}:${allowColonBeforeVerb ?? false}`,
        )
        .sort(),
      Object.entries(headers ?? {})
        .map(([name, value]) => `${name.toLowerCase()}:${value}`)
        .sort(),
    ]),
  );

/** Persist the review and its version without storing the generated call. */
export function reviewOf(call: ApiCall): CallReview {
  const secretInputs = call.inputs
    .filter(({ secret, secretPaths }) => secret || secretPaths?.length)
    .map(({ name, at, secret, secretPaths }) => ({
      name,
      at,
      ...(secret && { secret }),
      ...(secretPaths?.length && { secretPaths }),
    }));
  return {
    since: call.since,
    policy: policyOf(call),
    ...(call.leavesOut.length && { leavesOut: call.leavesOut }),
    ...(secretInputs.length && { secretInputs }),
  };
}

function matters(next: ApiCall, old: CallReview): boolean {
  return (
    policyOf(next) !== old.policy ||
    !!old.leavesOut?.some((name) => !next.leavesOut.includes(name)) ||
    !!old.secretInputs?.some((input) => {
      const now = next.inputs.find(
        ({ name, at }) => name === input.name && at === input.at,
      );
      return Boolean(
        now &&
          !now.secret &&
          (input.secret ||
            input.secretPaths?.some(
              (path) =>
                !now.secretPaths?.some(
                  (other) => JSON.stringify(path) === JSON.stringify(other),
                ),
            )),
      );
    })
  );
}

const suffix = (path: string) => path.split("/").filter(Boolean).join(" / ");
const uniqueDescriptions = (calls: ApiCall[]) => {
  const seen = new Map<string, number>();
  for (const { title } of calls) seen.set(title, (seen.get(title) ?? 0) + 1);
  return calls.map((call) =>
    seen.get(call.title) === 1
      ? call
      : { ...call, title: `${call.title} (${suffix(call.path)})` },
  );
};

function previewOf(call: ApiCall): ApiRead {
  const { inputs, leavesOut, needs, alternatives, headers } = call;
  return {
    inputs,
    leavesOut,
    needs,
    ...(alternatives && { alternatives }),
    ...(headers && { headers }),
  };
}

const savedOf = ({ description: _description, ...op }: Operation) =>
  JSON.stringify(op);

export function generate(
  service: string,
  config: ApiConfig,
  source: string | readonly string[],
  date: string,
  {
    previous,
    update = false,
    handmade = [],
  }: {
    previous?: Previous;
    update?: boolean;
    handmade?: readonly Tool[];
  } = {},
) {
  const sources = typeof source === "string" ? [source] : [...source];
  const hash = hashOf(sources.join("\n"));
  if (previous && !update && previous.description.hash !== hash) {
    throw new Error("The description changed. Run with --update.");
  }
  const revision = (previous?.description.update ?? 0) + 1;

  const parsed = sources.map((text) => readDescription(text, config.headers));
  const version = parsed.map(({ version }) => version).join(", ");
  const seen = new Map<string, Operation[]>();
  for (const op of parsed.flatMap(({ operations }) => operations)) {
    const shape = routeShape(op);
    seen.set(shape, [...(seen.get(shape) ?? []), op]);
  }
  const operations = [...seen.values()].flatMap((group) => {
    const [first, ...rest] = group;
    if (!first || rest.length === 0) return group;
    const same = rest.every((op) => savedOf(op) === savedOf(first));
    return same
      ? [first]
      : group.map((op) => ({
          ...op,
          skip: "the same route is described more than once",
        }));
  });
  const history = new Map(Object.entries(previous?.reviews ?? {}));
  const names = { ...previous?.names };
  const taken = new Set(Object.values(names));
  for (const group of config.groups) {
    if (group.mostIs === "ask" && !group.note?.trim())
      throw new Error(`A group without Allow needs a note: ${group.name}.`);
  }
  const groups = new Map(config.groups.map((group) => [group.name, group]));
  const ours = new Map(
    config.ours.map((entry) => [routeShape(entry), entry.tools]),
  );
  const safe = new Set((config.safe ?? []).map(routeShape));
  const ownTools = new Map(handmade.map((tool) => [tool.name, tool]));
  for (const route of config.writeGets ?? []) {
    if (
      !operations.some(
        (op) => op.method === route.method && op.path === route.path,
      )
    )
      throw new Error(`No call for ${routeKey(route)}.`);
  }
  const skipped: string[] = [];
  const cases = operations.flatMap((op) => {
    if (op.skip) {
      skipped.push(`${routeKey(op)} — ${op.skip}`);
      return [];
    }
    const group = config.group(op, op.tags);
    const allowInput = config.input;
    const configured = allowInput
      ? {
          ...op,
          inputs: op.inputs.flatMap((input) => allowInput(op, input) ?? []),
        }
      : op;
    const words = groups.get(group);
    if (!words || !group.startsWith(`${service}/`))
      throw new Error(`No group for ${routeKey(op)}.`);
    if (!/^[a-z0-9/-]+$/.test(group))
      throw new Error(`A group name is [a-z0-9/-]: ${group}.`);
    return [
      {
        op: configured,
        group,
        ...classify(
          configured,
          words.careful,
          config.readPosts?.some(
            (route) =>
              route.method === "POST" &&
              op.method === "POST" &&
              route.path === op.path,
          ),
          config.writeGets?.some(
            (route) =>
              (route.method === "GET" || route.method === "HEAD") &&
              op.method === route.method &&
              route.path === op.path,
          ),
        ),
        never: config.never(op),
      },
    ];
  });
  const omitted: string[] = [...skipped];
  const keyReads: string[] = [];
  const previewGets: ApiCall[] = [];
  const leftOut: ApiRoute[] = operations.flatMap((op) =>
    op.skip ? [{ method: op.method, path: op.path }] : [],
  );
  const calls = cases.flatMap(
    ({
      op,
      group,
      title,
      effect,
      careful: defaultCareful,
      never,
    }): ApiCall[] => {
      const careful =
        effect === "read"
          ? false
          : (config.careful?.(op, op.tags) ?? defaultCareful);
      const key = routeKey(op);
      const shape = routeShape(op);
      const covered = ours.get(shape);
      for (const name of covered ?? []) {
        const hand = ownTools.get(name);
        if (!hand) continue;
        if (
          (hand.effect !== "read" && effect === "read") ||
          (hand.careful && (!careful || careful === "Not checked by hand"))
        ) {
          throw new Error(`${key} has weaker classification than ${name}.`);
        }
      }
      if (never || covered) {
        omitted.push(
          `${key} — ${never ?? `already made by ${covered?.join(", ")}`}`,
        );
        leftOut.push({ method: op.method, path: op.path });
        if (covered && !never && op.method === "GET" && effect === "read")
          previewGets.push({
            name: "",
            method: op.method,
            path: op.path,
            title,
            description: op.description.slice(0, 300),
            effect,
            careful,
            group,
            ...(op.headers && { headers: op.headers }),
            since: revision,
            inputs: op.inputs,
            leavesOut: op.leavesOut,
            needs: op.needs,
            showsNow: false,
            old: op.old,
            ...(op.alternatives && { alternatives: op.alternatives }),
            ...(op.media && { media: op.media }),
          });
        return [];
      }
      if (
        op.method === "POST" &&
        config.readPosts?.some(
          (route) => route.method === "POST" && route.path === op.path,
        ) &&
        runsFreeText(op.inputs)
      )
        throw new Error(
          `${key} runs free text, so it cannot be a Read in readPosts.`,
        );
      if (
        op.method === "GET" &&
        effect === "read" &&
        namesKey(title, op.path) &&
        !safe.has(shape)
      ) {
        const line = `${key} — gives out a key`;
        omitted.push(line);
        keyReads.push(line);
        leftOut.push({ method: op.method, path: op.path });
        return [];
      }
      names[key] ??=
        Object.entries(names).find(([saved]) => {
          const [method, path] = saved.split(" ");
          return (
            method &&
            path &&
            routeShape({ method: method as typeof op.method, path }) === shape
          );
        })?.[1] ?? nameFor(service, op, taken);
      const name = names[key];
      const {
        method,
        path,
        inputs,
        leavesOut,
        old,
        needs,
        alternatives,
        media,
        headers,
      } = op;
      const call: ApiCall = {
        name,
        method,
        path,
        title,
        description: op.description.slice(0, 300),
        effect,
        careful,
        group,
        ...(headers && { headers }),
        since: revision,
        inputs,
        leavesOut,
        needs,
        showsNow: false,
        old,
        ...(alternatives && { alternatives }),
        ...(media && { media }),
      };
      const last = history.get(shape);
      return [
        {
          ...call,
          since: last && !matters(call, last) ? last.since : revision,
        },
      ];
    },
  );
  const kept = uniqueDescriptions(calls).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const previews = new Map(
    [...kept, ...previewGets]
      .filter((call) => call.method === "GET" && call.effect === "read")
      .map((call) => [call.path, call]),
  );
  const sorted = kept.map((call) => {
    const before = previews.get(call.path);
    return before && call.effect !== "read"
      ? {
          ...call,
          showsNow: true,
          before: previewOf(before),
        }
      : call;
  });
  const added = sorted.filter((call) => !history.has(routeShape(call)));
  const changed = sorted.filter(
    (call) =>
      history.has(routeShape(call)) &&
      history.get(routeShape(call))?.since !== call.since,
  );
  const current = new Set(sorted.map(routeShape));
  const removed = [...history.keys()].filter((key) => !current.has(key));
  const isSame =
    previous?.description.hash === hash &&
    !added.length &&
    !changed.length &&
    !removed.length;
  if (previous && !isSame && !update)
    throw new Error("The calls changed. Run with --update.");
  const description = isSame
    ? previous.description
    : { url: config.url, version, date, hash, update: revision };
  return {
    calls: sorted,
    reviews: Object.fromEntries(
      sorted.map((call) => [routeShape(call), reviewOf(call)]),
    ),
    names,
    description,
    added,
    changed,
    removed,
    omitted,
    keyReads,
    oddReads: sorted
      .filter((call) => {
        if (call.method !== "GET" && call.method !== "HEAD") return false;
        if (call.effect !== "read") return false;
        const verb = firstWord(call.title);
        return verb !== "" && !knownWord(reads, verb);
      })
      .map(routeKey),
    leftOut: leftOut.sort((a, b) =>
      `${a.method} ${a.path}`.localeCompare(`${b.method} ${b.path}`),
    ),
    readPosts: sorted
      .filter((call) => call.method === "POST" && call.effect === "read")
      .map(routeKey),
    writeGets: sorted
      .filter((call) => safeRead(call) && call.effect !== "read")
      .map(routeKey),
    makesKeys: sorted
      .filter((call) => call.careful === "Makes a key")
      .map(routeKey),
  };
}
