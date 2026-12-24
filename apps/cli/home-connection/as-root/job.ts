import { z } from "zod";

/** The hidden commands behind `agent-tools home-connection`. */
export const AS_ROOT = "as-root";
export const AS_SERVICE = "as-service";

/** The user's own sign-in, to ask the hosted app with. It only ever goes through a pipe. */
const loginSchema = z.object({ app: z.url(), token: z.string() });

/** What the part that runs as root is asked to do. */
export const jobSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("install"),
    login: loginSchema,
    /** The user agreed to use what `install` didn't make. */
    mayUseExisting: z.boolean(),
  }),
  z.object({ action: z.literal("upgrade"), login: loginSchema }),
  z.object({ action: z.literal("uninstall") }),
]);
export type Job = z.output<typeof jobSchema>;

/** The first thing the part that runs as root says: sudo allowed it, and something may change from here on. */
export const startedSchema = z.object({ event: z.literal("started") });

/** The part that runs as the service's user signs in, or checks the sign-in that's there. */
export const signInJobSchema = z.object({ app: z.url() });

/** What it says at the end. */
export const signedInSchema = z.object({
  event: z.literal("signed-in"),
  isNew: z.boolean(),
  machine: z.object({ id: z.string(), name: z.string() }),
});

/**
 * Reads the job, which is one line. When the program that sent it ends, however
 * that happens, `stop` ends this one too, instead of going on where nobody can see it.
 */
export async function readJob<Schema extends z.ZodType>(
  schema: Schema,
  stop: () => unknown,
): Promise<z.output<Schema>> {
  const input = Bun.stdin.stream().getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (!text.includes("\n")) {
    const { done, value } = await input.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  void (async () => {
    while (!(await input.read()).done);
    stop();
  })();
  return schema.parse(JSON.parse(text));
}
