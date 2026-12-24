import {
  defineTool,
  type Plan,
  type PreviewedTool,
  type Tool,
  type ToolDefinition,
} from "@agent-tools/internal";
import type { z } from "zod";
import { connect, type KumaContext } from "./connect";
import { type KumaSession, withSession } from "./operations/session";

/** `defineTool` with the way to read Uptime Kuma worked out. */
export const defineKumaTool = <Input extends z.ZodObject>(
  definition: ToolDefinition<Input, KumaContext>,
): Tool =>
  defineTool<Input>({
    ...definition,
    run: async (input, context) =>
      definition.run(input, await connect(context)),
  });

type Change<Input extends z.ZodObject> = Omit<
  PreviewedTool<Input, KumaContext>,
  "preview" | "run"
> & {
  /** Reads what is there on the session, and says what would change. */
  plan(session: KumaSession, input: z.output<Input>): Promise<Plan>;
};

/** For a change. It takes a sign-in, and the change is made on the socket that planned it. */
export const defineKumaChange = <Input extends z.ZodObject>({
  plan,
  ...definition
}: Change<Input>): Tool =>
  defineTool<Input>({
    ...definition,
    preview: async (input, context) =>
      withSession(
        await connect(context),
        async (session) => (await plan(session, input)).description,
      ),
    run: async (input, context) =>
      withSession(await connect(context), async (session) =>
        (await plan(session, input)).apply(),
      ),
  } satisfies PreviewedTool<Input>);
