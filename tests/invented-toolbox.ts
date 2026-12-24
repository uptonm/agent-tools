import {
  defineTool,
  type OwnPart,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { OwnToolbox } from "../apps/mcp/toolboxes";

// Agent Tools has no part of its own with tools yet. This is one for the
// tests: a notebook that every caller of one owner shares. Its name isn't in
// `OwnPart`, which is the only thing that a real one adds outside its folder.

/** As a real one has it, in `OwnPart`. */
export const NOTEBOOK = "notebook" as OwnPart;

export const LIST = "notebook_list_notes";
export const ADD = "notebook_add_note";
export const DELETE = "notebook_delete_note";

interface Note {
  readonly userId: string;
  readonly text: string;
  readonly by: ToolContext["calledBy"];
}

let notes: Note[] = [];
/** What each run got to work with, the last one last. */
let contexts: ToolContext[] = [];
/** The same for each preview. */
let previews: ToolContext[] = [];

export const notebookState = {
  notes: () => notes,
  contexts: () => contexts,
  previews: () => previews,
  /** How often any of its tools ran, a preview not counted. */
  runs: () => contexts.length,
  reset(...texts: string[]) {
    notes = texts.map((text) => ({
      userId: "user_owner",
      text,
      by: undefined,
    }));
    contexts = [];
    previews = [];
  },
};

const mine = ({ userId }: ToolContext) =>
  notes.filter((note) => note.userId === userId);

const list = defineTool({
  name: LIST as `${OwnPart}_${string}`,
  description: "List the notes in the notebook.",
  effect: "read",
  input: z.object({}),
  async run(_, context) {
    contexts.push(context);
    return { notes: mine(context).map(({ text }) => text) };
  },
});

const add = defineTool({
  name: ADD as `${OwnPart}_${string}`,
  description: "Add a note to the notebook.",
  effect: "write",
  careful: false,
  input: z.object({ text: z.string().min(1) }),
  privateInputs: ["text"],
  action: () => "add a note",
  async run({ text }, context) {
    contexts.push(context);
    notes.push({ userId: context.userId, text, by: context.calledBy });
    return { count: mine(context).length };
  },
});

const remove = defineTool({
  name: DELETE as `${OwnPart}_${string}`,
  title: "Tear out a note",
  description: "Delete a note from the notebook, by its number.",
  effect: "destructive",
  careful: "Deletes",
  input: z.object({ number: z.coerce.number().int().min(1) }),
  action: ({ number }) => `delete note ${number}`,
  async preview({ number }, context) {
    previews.push(context);
    const note = mine(context)[number - 1];
    if (!note) throw new ToolError("not_found", `There is no note ${number}.`);
    return `Would delete the note "${note.text}".`;
  },
  async run({ number }, context) {
    contexts.push(context);
    const note = mine(context)[number - 1];
    if (!note) throw new ToolError("not_found", `There is no note ${number}.`);
    notes = notes.filter((each) => each !== note);
    return { deleted: note.text };
  },
});

export const notebook: OwnToolbox = {
  service: NOTEBOOK,
  label: "Notebook",
  about: "Notes that every agent shares",
  icon: "layers",
  access: "off",
  tools: [list, add, remove],
};
