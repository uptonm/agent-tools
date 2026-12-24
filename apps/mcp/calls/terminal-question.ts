import { createHash } from "node:crypto";
import {
  type AnsweredCall,
  type ServiceAsks,
  type TerminalQuestion,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { connectionVersion } from "../approvals/connection-version";
import type { MachineCaller } from "../auth/caller";
import { open, seal } from "../server/sealed";
import type { FoundTool } from "./run-tool";

/**
 * A service's own question, for the person who runs the CLI. Nothing is saved
 * here: the CLI gets a sealed ticket, and brings it back with the answer.
 */

const MINUTES_TO_ANSWER = 5;

export type Answered = Pick<AnsweredCall, "ticket" | "choice">;

/** The answers that let the call go on, and what the service wants back with them. */
const ticketSchema = z.object({
  yes: z.array(z.string()),
  state: z.string(),
  expiresAt: z.number(),
});

/** A ticket opens only for the same machine, tool, input and connection. */
async function purposeOf(
  { userId, machineId }: MachineCaller,
  { connector, tool }: FoundTool,
  input: unknown,
): Promise<string> {
  const connection = await connectionVersion(userId, connector.service);
  const call = createHash("sha256")
    .update(JSON.stringify([tool.name, input, connection]))
    .digest("base64url");
  return `question/${machineId}/${call}`;
}

export async function toTerminalQuestion(
  caller: MachineCaller,
  found: FoundTool,
  input: unknown,
  { question, state }: ServiceAsks,
): Promise<TerminalQuestion> {
  const { from, title, message, choices } = question;
  const ticket: z.input<typeof ticketSchema> = {
    yes: choices.filter(({ isNo }) => !isNo).map(({ value }) => value),
    state,
    expiresAt: Date.now() + MINUTES_TO_ANSWER * 60_000,
  };
  return {
    from,
    title,
    message,
    choices: choices.map(({ value, label, isNo }) => ({ value, label, isNo })),
    ticket: seal(
      caller.userId,
      await purposeOf(caller, found, input),
      JSON.stringify(ticket),
    ),
  };
}

/** The yes that somebody gave, if it's for exactly this call and still counts. */
export async function openAnswer(
  caller: MachineCaller,
  found: FoundTool,
  input: unknown,
  { ticket, choice }: Answered,
): Promise<NonNullable<ToolContext["answer"]>> {
  const purpose = await purposeOf(caller, found, input);
  const opened = open(caller.userId, purpose, ticket);
  if (opened === undefined) {
    throw new ToolError(
      "invalid_input",
      "This answer belongs to another call, or the connection changed. Nothing was changed. Run the command again.",
    );
  }
  const { yes, state, expiresAt } = ticketSchema.parse(JSON.parse(opened));
  if (Date.now() > expiresAt) {
    throw new ToolError(
      "approval_required",
      `The answer took longer than ${MINUTES_TO_ANSWER} minutes, so nothing was changed. Run the command again.`,
    );
  }
  if (!yes.includes(choice)) {
    throw new ToolError(
      "invalid_input",
      "That isn't a yes. Nothing was changed.",
    );
  }
  return { choice, state };
}
