import {
  AnswerOutdated,
  ServiceAsks,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { SERVERS, type Server } from "./addresses";

/**
 * Before some changes, Google's servers ask the owner themselves. The call then
 * comes back undone, with a question, and is sent once more with the answer.
 * https://developers.google.com/workspace/guides/mcp-elicitation
 */

const isYes = (value: string) => /(^|_)ALLOW(_|$)/.test(value);
const isNo = (value: string) => /(^|_)DENY(_|$)/.test(value);
const isLasting = (value: string) => /(^|_)ALWAYS(_|$)/.test(value);

/** Only a question that's answered with a yes or a no. Nobody here could answer another. */
const requestSchema = z.object({
  method: z.literal("elicitation/create"),
  params: z.object({
    mode: z.literal("form").default("form"),
    // More than anybody reads on a phone before they decide.
    message: z.string().max(20_000),
    requestedSchema: z.object({
      properties: z.record(
        z.string(),
        z.object({
          type: z.literal("string"),
          title: z.string().default(""),
          enum: z
            .array(z.string().refine((value) => isYes(value) !== isNo(value)))
            .refine((values) => values.some(isYes)),
          enumNames: z.array(z.string()).default([]),
        }),
      ),
    }),
  }),
});

const askingSchema = z.object({
  inputRequests: z.record(z.string(), requestSchema),
  requestState: z.string().min(1),
});

const ABOUT_LASTING =
  "Google keeps a lasting answer for 90 days, for all your agents, also after you disconnect Google here. It may still ask again, and what you approve here stays the same. You can take it back in Google Workspace Studio: Settings, Permissions, Non-Google.";

/** What has to come back with the answer. */
const stateSchema = z.object({
  request: z.string(),
  field: z.string(),
  requestState: z.string(),
  /** Stands for the exact call that Google asked about. */
  call: z.string(),
});

const only = <Value>(values: Record<string, Value>) => {
  const [first, ...others] = Object.entries(values);
  return others.length === 0 ? first : undefined;
};

/** The question in a call's result. `call` stands for that exact call. */
export function readQuestion(
  server: Server,
  result: unknown,
  call: string,
): ServiceAsks {
  const { label } = SERVERS[server];
  const asking = askingSchema.safeParse(result).data;
  const [request, form] = (asking && only(asking.inputRequests)) ?? [];
  const [field, answers] =
    (form && only(form.params.requestedSchema.properties)) ?? [];
  if (!asking || !request || !form || !field || !answers) {
    throw new ToolError(
      "upstream",
      `${label} asks the owner something that can't be shown here. Nothing was changed. They can do this in ${label} itself.`,
    );
  }
  const { requestState } = asking;
  const state = { request, field, requestState, call };
  const choices = answers.enum.map((value, index) => ({
    value,
    label: answers.enumNames[index] ?? value,
    isNo: isNo(value),
    isLasting: isLasting(value),
  }));
  return new ServiceAsks(
    {
      from: label,
      title: answers.title,
      message: form.params.message,
      choices,
      ...(choices.some((each) => each.isLasting && !each.isNo) && {
        aboutLasting: ABOUT_LASTING,
      }),
    },
    JSON.stringify(state satisfies z.input<typeof stateSchema>),
  );
}

/**
 * What to send along with the call that the owner said yes to. A no is never
 * sent: this is the call itself, and Google runs it when it has nothing to ask
 * any more.
 */
export function withAnswer(
  { choice, state }: NonNullable<ToolContext["answer"]>,
  call: string,
): object {
  if (!isYes(choice) || isNo(choice)) {
    throw new Error("Only a yes may be sent to Google.");
  }
  const asked = stateSchema.parse(JSON.parse(state));
  if (asked.call !== call) throw new AnswerOutdated();
  const { request, field, requestState } = asked;
  return {
    requestState,
    inputResponses: {
      [request]: { action: "accept", content: { [field]: choice } },
    },
  };
}
