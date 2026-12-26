import {
  API_MOST_BYTES,
  jsonIn,
  type ServedConnector,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "./client";
import { hidePastFields } from "./operations/past";
import { findPasswords, isText } from "./operations/states";

const parts = z.looseObject({
  entity_id: z.string().min(1).optional(),
  context_entity_id: z.string().min(1).optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
  context_attributes: z.record(z.string(), z.unknown()).optional(),
});

const history = z.array(z.array(parts));
const logbook = z.array(parts);
type Entry = z.output<typeof parts>;

const currentFields = /^\/api\/states\/([^/]+)$/;
const historyPath = /^\/api\/history\/period(?:\/|$)/;
const logbookPath = /^\/api\/logbook(?:\/|$)/;

export const needsStateFilter = ({
  method,
  path,
}: {
  method: string;
  path: string;
}) =>
  method === "GET" &&
  (currentFields.test(path) ||
    historyPath.test(path) ||
    logbookPath.test(path));

function readJson<Data extends z.ZodType>(
  schema: Data,
  answer: Parameters<typeof jsonIn>[0],
): z.output<Data> {
  const data = schema.safeParse(jsonIn(answer));
  if (answer.bytes.byteLength <= API_MOST_BYTES && data.success)
    return data.data;
  throw new ToolError(
    "upstream",
    "Home Assistant did not return a complete state response that can be filtered.",
  );
}

export const filterHomeAnswer: NonNullable<
  NonNullable<ServedConnector["homeApi"]>["filter"]
> = async (request, answer, read) => {
  if (!needsStateFilter(request)) return answer;
  if (answer.status < 200 || answer.status >= 300) {
    return { ...answer, bytes: new Uint8Array() };
  }
  const client: Pick<AssistantClient, "get"> = {
    async get(path, schema) {
      const current = await read(path);
      if (current.status !== 200) {
        throw new ToolError(
          "upstream",
          "Home Assistant could not confirm which entities are passwords.",
        );
      }
      return readJson(schema, current);
    },
  };
  const find = (entries: readonly Entry[]) =>
    findPasswords(
      client,
      entries.flatMap((entry) => [entry.entity_id, entry.context_entity_id]),
    );
  const filter = (
    entries: readonly Entry[],
    password: (entity: unknown) => boolean,
    inheritedEntity?: string,
  ) => {
    const privateState = (
      entity: string | undefined,
      attributes: Entry["attributes"],
    ) =>
      !entity ||
      (isText(entity) && (password(entity) || attributes?.mode !== "text"));
    return entries.map((entry) => {
      const own = privateState(
        entry.entity_id ?? inheritedEntity,
        entry.attributes,
      )
        ? hidePastFields(entry, "state", "message")
        : entry;
      return privateState(entry.context_entity_id, entry.context_attributes)
        ? hidePastFields(own, "context_state", "context_message")
        : own;
    });
  };

  let filtered: unknown;
  const state = currentFields.exec(request.path);
  if (state?.[1]) {
    const entity = decodeURIComponent(state[1]);
    const entry = readJson(parts, answer);
    if (entry.entity_id !== entity) {
      throw new ToolError(
        "upstream",
        "Home Assistant returned a different entity.",
      );
    }
    [filtered] = filter([entry], await find([entry]));
  } else if (historyPath.test(request.path)) {
    const groups = readJson(history, answer);
    // A history series identifies its entity on the first entry. Compact
    // entries can omit the ID and mode, so text entries fail closed.
    const entities = groups.flatMap((group) =>
      group.flatMap((entry) => [
        entry.entity_id ?? group[0]?.entity_id,
        entry.context_entity_id,
      ]),
    );
    const passwords = await findPasswords(client, entities);
    filtered = groups.map((group) =>
      filter(group, passwords, group[0]?.entity_id),
    );
  } else {
    const entries = readJson(logbook, answer);
    filtered = filter(entries, await find(entries));
  }
  return { ...answer, bytes: Buffer.from(JSON.stringify(filtered)) };
};
