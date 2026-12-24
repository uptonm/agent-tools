import {
  describeChanges,
  type FieldChange,
  type Plan,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { AssistantClient } from "../client";
import { findState } from "./find-entity";
import { callService } from "./services";
import { canDo, friendlyName, listStates, nameOf, type State } from "./states";

const DOMAIN = "todo";
const CAN = {
  create: 1,
  delete: 2,
  update: 4,
  setDate: 16,
  setTime: 32,
  describe: 64,
} as const;

export const STATUSES = ["open", "done"] as const;
type Status = (typeof STATUSES)[number];
const STATUS = { open: "needs_action", done: "completed" } as const;

const itemSchema = z.object({
  uid: z.string().nullish(),
  summary: z.string().nullish(),
  status: z.string().nullish(),
  due: z.string().nullish(),
  description: z.string().nullish(),
});
type Item = z.output<typeof itemSchema>;

const answerSchema = z.object({
  service_response: z.record(
    z.string(),
    z.object({ items: z.array(itemSchema) }),
  ),
});

async function readItems(
  client: AssistantClient,
  lists: readonly State[],
  status?: Status,
) {
  if (lists.length === 0) return [];
  const { service_response } = await client.ask(
    "/api/services/todo/get_items?return_response",
    {
      entity_id: lists.map(({ entity_id }) => entity_id),
      ...(status && { status: STATUS[status] }),
    },
    answerSchema,
  );
  return lists.map((list) => ({
    list,
    items: service_response[list.entity_id]?.items ?? [],
  }));
}

const show = ({ uid, summary, status, due, description }: Item) => ({
  id: uid ?? null,
  item: summary ?? null,
  isDone: status === STATUS.done,
  due: due ?? null,
  description: description ?? null,
});

/** Of one list, or of all of them. */
export async function listItems(
  client: AssistantClient,
  { list, status }: { list?: string | undefined; status?: Status | undefined },
) {
  const lists =
    list === undefined
      ? await listStates(client, DOMAIN)
      : [await findState(client, { domain: DOMAIN, ref: list, match: "part" })];
  const found = await readItems(client, lists, status);
  return found.map((each) => ({
    list: each.list.entity_id,
    name: friendlyName(each.list) ?? null,
    items: each.items.map(show),
  }));
}

/** A day, or a day and a time. */
export interface Due {
  due?: string | undefined;
}

const isDay = (due: string) => /^\d{4}-\d{2}-\d{2}$/.test(due);

const toDueField = (due: string | undefined) =>
  due === undefined
    ? {}
    : isDay(due)
      ? { due_date: due }
      : { due_datetime: due };

/** Refuses what the list can't keep, because Home Assistant says it in fewer words. */
async function findList(
  client: AssistantClient,
  ref: string,
  needs: { toDo: keyof typeof CAN; due?: string; description?: string },
): Promise<State> {
  const list = await findState(client, { domain: DOMAIN, ref, match: "exact" });
  const { toDo, due, description } = needs;
  const refuse = (what: string) => {
    throw new ToolError(
      "invalid_input",
      `The list ${nameOf(list)} doesn't let anyone ${what}.`,
    );
  };
  if (!canDo(list, CAN[toDo])) refuse(`${toDo} its items`);
  if (due !== undefined) {
    if (isDay(due) && !canDo(list, CAN.setDate)) refuse("set a due date");
    if (!isDay(due) && !canDo(list, CAN.setTime)) refuse("set a due time");
  }
  if (description !== undefined && !canDo(list, CAN.describe)) {
    refuse("describe its items");
  }
  return list;
}

interface NewItem extends Due {
  list: string;
  item: string;
  description?: string | undefined;
}

export async function addItem(
  client: AssistantClient,
  { list: ref, item, due, description }: NewItem,
) {
  const list = await findList(client, ref, {
    toDo: "create",
    ...(due !== undefined && { due }),
    ...(description !== undefined && { description }),
  });
  await callService(client, "todo.add_item", {
    entity_id: list.entity_id,
    item,
    ...toDueField(due),
    ...(description !== undefined && { description }),
  });
  return { list: list.entity_id, added: item };
}

/** By its ID, or by its whole text. Home Assistant itself would take the first of several. */
async function findItem(client: AssistantClient, list: State, ref: string) {
  const [found] = await readItems(client, [list]);
  const items = found?.items ?? [];
  const byId = items.filter(({ uid }) => uid === ref);
  const byText = items.filter(
    ({ summary }) => summary?.toLowerCase() === ref.toLowerCase(),
  );
  // One that's done often has the same text as one that isn't.
  const open = byText.filter(({ status }) => status !== STATUS.done);
  const matches = [byId, open, byText].find(({ length }) => length > 0) ?? [];
  const [item, ...others] = matches;
  if (!item) {
    throw new ToolError(
      "not_found",
      `No item "${ref}" in ${nameOf(list)}. assistant_list_todo_items has them.`,
    );
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `More than one item "${ref}" in ${nameOf(list)}. Use its ID, from assistant_list_todo_items.`,
    );
  }
  return { item, id: item.uid ?? item.summary ?? ref };
}

interface ItemChange extends Due {
  list: string;
  item: string;
  rename?: string | undefined;
  status?: Status | undefined;
  description?: string | undefined;
}

export async function planItemUpdate(
  client: AssistantClient,
  { list: ref, item: itemRef, rename, status, due, description }: ItemChange,
): Promise<Plan> {
  const list = await findList(client, ref, {
    toDo: "update",
    ...(due !== undefined && { due }),
    ...(description !== undefined && { description }),
  });
  const { item, id } = await findItem(client, list, itemRef);
  const changes: FieldChange[] = [
    { name: "Text", before: item.summary ?? null, after: rename },
    {
      name: "Status",
      before: item.status === STATUS.done ? "done" : "open",
      after: status,
    },
    { name: "Due", before: item.due ?? null, after: due },
    {
      name: "Description",
      before: item.description ?? null,
      after: description,
    },
  ];
  const lines = describeChanges(changes);
  return {
    description: [
      `"${item.summary}" in ${nameOf(list)}`,
      ...(lines.length > 0 ? lines : ["Nothing would change."]),
    ].join("\n"),
    async apply() {
      await callService(client, "todo.update_item", {
        entity_id: list.entity_id,
        item: id,
        ...(rename !== undefined && { rename }),
        ...(status && { status: STATUS[status] }),
        ...toDueField(due),
        ...(description !== undefined && { description }),
      });
      return { list: list.entity_id, item: rename ?? item.summary ?? null };
    },
  };
}

export async function planItemRemoval(
  client: AssistantClient,
  { list: ref, item: itemRef }: { list: string; item: string },
): Promise<Plan> {
  const list = await findList(client, ref, { toDo: "delete" });
  const { item, id } = await findItem(client, list, itemRef);
  const { isDone, due, description } = show(item);
  return {
    description: [
      `Would remove "${item.summary}" from ${nameOf(list)}. It can't be brought back.`,
      `It's ${isDone ? "done" : "open"}${due ? `, due ${due}` : ""}.`,
      ...(description ? [description] : []),
    ].join("\n"),
    async apply() {
      await callService(client, "todo.remove_item", {
        entity_id: list.entity_id,
        item: id,
      });
      return { list: list.entity_id, removed: item.summary ?? null };
    },
  };
}
