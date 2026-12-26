import type { Service } from "@agent-tools/internal";
import { readSettings } from "../../../../db/queue";
import { countApproved } from "../../../../db/repo-texts";
import { specsOf } from "../../../../repo-texts/specs";
import { count } from "../../../../texts/hidden";

/** What a switch would stop, and what comes back with it. */
export interface Use {
  readonly whileOn: string;
  readonly whileOff: string;
}

/** Says what uses one of them, by its ID and its name. Undefined for nothing. */
export async function readUses(
  userId: string,
  service: Service,
): Promise<(id: string, name: string) => Use | undefined> {
  if (service !== "github") return () => undefined;
  const [{ projects }, approved] = await Promise.all([
    readSettings(userId),
    countApproved(specsOf(userId)),
  ]);
  const inQueue = new Set(projects.map(({ repo }) => repo.toLowerCase()));
  return (id, name) => {
    const isInQueue = inQueue.has(`github.com/${name}`.toLowerCase());
    const specs = approved.get(Number(id)) ?? 0;
    if (!isInQueue && specs === 0) return undefined;
    const back = specs === 1 ? "comes" : "come";
    return {
      whileOn: [
        isInQueue && "The queue works on it.",
        specs > 0 && `You approved ${specs} of its specs.`,
      ]
        .filter(Boolean)
        .join(" "),
      whileOff: [
        isInQueue && "The queue starts nothing there.",
        specs > 0 &&
          `${count(specs, "spec")} that you approved ${back} back with it.`,
      ]
        .filter(Boolean)
        .join(" "),
    };
  };
}
