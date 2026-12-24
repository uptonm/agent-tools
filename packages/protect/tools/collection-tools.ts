import type { Tool } from "@agent-tools/internal";
import { z } from "zod";
import {
  type Collection,
  getFromCollection,
  listCollection,
} from "../operations/collections";
import { defineProtectTool } from "../protect-tool";
import { full, refTo } from "./inputs";

interface Words {
  name: `protect_${string}`;
  description: string;
}

/** A tool that lists a collection, with the fields worth listing. */
export const listTool = (
  collection: Collection,
  { name, description }: Words,
): Tool =>
  defineProtectTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({ full }),
    run: (input, client) => listCollection(client, collection, input.full),
  });

/** A tool that returns every field of one item, without its secrets. */
export const getTool = (
  collection: Collection,
  { name, description }: Words,
): Tool =>
  defineProtectTool({
    name,
    description,
    effect: "read",
    input: z.strictObject({ name: refTo(collection.one) }),
    run: (input, client) => getFromCollection(client, collection, input.name),
  });
