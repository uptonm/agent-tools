import { z } from "zod";
import { open, seal } from "../../server/sealed";

const PURPOSE = "go-on";

const goOnSchema = z.object({
  /** The service that was just connected. */
  label: z.string(),
  /** Its page here. */
  page: z.string(),
  /** Where the service wants the browser to go on to. */
  next: z.url(),
});
type GoOn = z.output<typeof goOnSchema>;

/** The page that says it worked, and goes on by itself. Sealed, so a link from elsewhere can't lead anywhere. */
export function goOnPath(userId: string, goOn: GoOn): string {
  const to = seal(userId, PURPOSE, JSON.stringify(goOn));
  return `/connected?${new URLSearchParams({ to })}`;
}

export function readGoOn(userId: string, to: unknown): GoOn | undefined {
  if (typeof to !== "string") return undefined;
  const text = open(userId, PURPOSE, to);
  return text === undefined ? undefined : goOnSchema.parse(JSON.parse(text));
}
