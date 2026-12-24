import { newTag } from "@agent-tools/cloudflare/home-box";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { listMachines } from "../../db/machines";
import { open, seal } from "../../server/sealed";

/** What the owner saw and agreed to. The run gets exactly this, and takes nothing else from the browser. */
const planSchema = z.object({
  machineId: z.string(),
  /** Null for the usual one, in the owner's domain. Only the sign-in at Cloudflare shows which domains they have. */
  hostname: z.string().nullable(),
  /** Everything it makes is named after this. */
  tag: z.string(),
  /** The tag of what an earlier run left behind, which this one deletes first. */
  removes: z.string().nullable(),
});
export type Plan = z.output<typeof planSchema>;

const PURPOSE = "home box plan";

const label = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
const hostnameSchema = z
  .string()
  .trim()
  .toLowerCase()
  // Some paste the whole address.
  .transform((text) => text.replace(/^https:\/\//, "").replace(/[./]+$/, ""))
  .pipe(
    z
      .string()
      .max(253)
      .regex(new RegExp(`^${label}(?:\\.${label}){2,}$`)),
  );

const askedSchema = z.object({
  machineId: z.uuid(),
  hostname: z
    .string()
    .trim()
    .length(0)
    .optional()
    .transform(() => null)
    .or(hostnameSchema),
});

/** The machine a home box can be: the user's own, and not revoked. */
export async function findUsableMachine(userId: string, machineId: string) {
  const machines = await listMachines(userId);
  return machines.find(({ id, revokedAt }) => id === machineId && !revokedAt);
}

/** Undefined when what was asked for can't be a home box. */
export async function makePlan(
  userId: string,
  asked: unknown,
  removes: string | null,
) {
  const { data } = askedSchema.safeParse(asked);
  const machine = data && (await findUsableMachine(userId, data.machineId));
  if (!data || !machine) return undefined;
  const plan: Plan = { ...data, tag: newTag(), removes };
  return { plan, machine, sealed: seal(userId, PURPOSE, JSON.stringify(plan)) };
}

export function openPlan(userId: string, sealed: unknown): Plan {
  const text =
    typeof sealed === "string" ? open(userId, PURPOSE, sealed) : undefined;
  if (text !== undefined) return planSchema.parse(JSON.parse(text));
  throw new ToolError(
    "invalid_input",
    "That didn't come from the plan on this page. Start again.",
  );
}
