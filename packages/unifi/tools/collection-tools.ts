import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import {
  type Collection,
  getFromCollection,
  listCollection,
  listInFull,
} from "../operations/collections/collection";
import { defineUnifiTool } from "../unifi-tool";
import { full, text } from "./inputs";

type Name = `unifi_${string}`;

interface ListTool {
  name: Name;
  description: string;
  /** For lists that need more than the collection itself. */
  list?(client: UnifiClient): Promise<unknown>;
}

/** A tool that lists a collection, with the fields worth listing. */
export const listTool = (
  collection: Collection,
  { name, description, list }: ListTool,
): Tool =>
  defineUnifiTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({}),
    run: (_input, client) =>
      list ? list(client) : listCollection(client, collection),
  });

/** The same, with a `full` input for the lists that have no get tool or that people filter themselves. */
export const listToolWithFull = (
  collection: Collection,
  { name, description }: ListTool,
): Tool =>
  defineUnifiTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({ full }),
    run: (input, client) =>
      input.full
        ? listInFull(client, collection)
        : listCollection(client, collection),
  });

interface GetTool {
  name: Name;
  description: string;
  /** What to call the thing by. */
  help?: string;
}

/** A tool that returns every field of one item, without its secrets. */
export const getTool = (
  collection: Collection,
  {
    name,
    description,
    help = "Its exact name or ID, or a part of the name that only it has.",
  }: GetTool,
): Tool =>
  defineUnifiTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({ name: text().describe(help) }),
    run: (input, client) => getFromCollection(client, collection, input.name),
  });
