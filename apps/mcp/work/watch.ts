import { randomUUID } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { noteChange } from "../db/work";
import { forgetUnlessThere, issueOrNone } from "./held";

// What `calls` asks around every call of a connector's tool. An agent with
// Linear's Writes can write a task's words with Linear's own tools, and
// Linear shows that as the owner's doing. Every such call comes through here,
// so this is where Tasks gets to know it.

/** Who calls, as far as this has to know. A machine counts as the owner. */
interface Caller {
  readonly kind: "agent" | "machine";
  readonly userId: string;
  readonly agentId?: string;
}

const CREATE = "linear_create_issue";
const UPDATE = "linear_update_issue";

/**
 * What of an issue Tasks hands on as it is, or offers by. A project counts,
 * because its name goes along as the task's epic, and an agent can have chosen
 * that name. Its priority, assignee, labels, estimate, dates, comments and
 * links bring no new instructions, so they aren't in it.
 */
const WORDS = ["title", "description", "state", "project"];

const given = (input: unknown): Record<string, unknown> => ({
  ...Object(input),
});

/** Whether the call changes anything. Linear's tools take the same exact `true`, and only show what they would do without it. */
const isConfirmed = (input: unknown) => given(input).confirm === true;

/** Whether an update writes words or the state. Emptying the description does too. */
function writesWords(input: unknown): boolean {
  const { clear, ...fields } = given(input);
  return (
    WORDS.some((name) => fields[name] !== undefined) ||
    String(clear ?? "")
      .split(",")
      .some((field) => field.trim() === "description")
  );
}

/** The issue that an update names, as Linear's tool reads it: eng-12 is ENG-12 there. */
function refIn(input: unknown): string {
  const ref = String(given(input).issue ?? "").trim();
  return /^[a-z][a-z0-9]*-\d+$/i.test(ref)
    ? ref.toUpperCase()
    : ref.toLowerCase();
}

/** Linear's ID of the issue in a tool's answer. */
function issueIn(output: unknown): string | undefined {
  const { id } = Object(Object(output).issue);
  return typeof id === "string" ? id : undefined;
}

/**
 * Runs a connector's tool, and notes on the task's row when an agent made an
 * issue or wrote one's words with it. Then nobody is offered that task until
 * the owner has said yes on the Tasks page.
 *
 * A change is noted before Linear is asked and again after, whether it worked
 * or not: if this dies in between, the task waits for a yes that it may not
 * have needed, and never the other way round. The second note is what counts
 * against a yes that the owner gave while the change was on its way. When
 * Linear can't say which issue is meant, the call fails before anything
 * changes. When the second note fails, Linear has answered already, so that's
 * logged and the call's answer goes out: the first note stands.
 *
 * Left as it is: the owner says yes after the first note and before Linear
 * has the change, and the site dies, or the second note fails. Then that yes
 * stands for words that they didn't see. It takes both in the same moment.
 *
 * A new issue gets an ID of our own, which `run` hands to the tool, and its
 * row is written before Linear hears of it. The usual way to lose an answer
 * isn't a crash: Linear makes the issue and answers too late. When Linear
 * refuses, the row goes only if Linear says that it has no such issue.
 */
export async function watched<Output>(
  { kind, userId, agentId }: Caller,
  tool: string,
  input: unknown,
  run: (made?: { readonly id: string }) => Promise<Output>,
): Promise<Output> {
  const isAgents = kind === "agent" && agentId !== undefined;
  if (!isAgents || !isConfirmed(input)) return run();
  const note = (issueId: string) =>
    noteChange(userId, issueId, agentId, new Date());
  /** For an issue that's noted already. Linear has answered, so the call did what it did. */
  const noteAgain = async (issueId: string) => {
    try {
      await note(issueId);
    } catch {
      console.error("Tasks couldn't note an agent's change a second time.");
    }
  };
  if (tool === CREATE) {
    const id = randomUUID();
    await note(id);
    let output: Output;
    try {
      output = await run({ id });
    } catch (error) {
      if (error instanceof ToolError) await forgetUnlessThere(userId, id);
      throw error;
    }
    // Should the issue ever come back under another ID, that one is noted, and ours was never one.
    const made = issueIn(output);
    if (made !== undefined && made !== id) {
      await note(made);
      await forgetUnlessThere(userId, id);
    }
    return output;
  }
  if (tool !== UPDATE || !writesWords(input)) return run();
  // The tool itself refuses a name that Linear doesn't have.
  const ref = refIn(input);
  const issue = ref === "" ? undefined : await issueOrNone(userId, ref);
  if (issue) await note(issue.id);
  let changed: string | undefined;
  try {
    const output = await run();
    changed = issueIn(output);
    return output;
  } finally {
    if (issue) await noteAgain(issue.id);
    // Should Linear ever answer with another issue than it was asked for.
    if (changed !== undefined && changed !== issue?.id) await note(changed);
  }
}
