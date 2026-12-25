import type { BadgeProps } from "@agent-tools/design-kit";
import type { MachineKind } from "../../../sign-ins/kind";

/** The word for each kind of machine, and what it means in one line. */
export const KIND: Record<
  MachineKind,
  { label: string; tone: BadgeProps["tone"]; means: string }
> = {
  open: {
    label: "Open",
    tone: "warning",
    means:
      "A sign-in there counts as you, so whatever uses it does too. Or an agent there could read a sign-in of yours that works. Nothing says that its agents are kept apart from it.",
  },
  separate: {
    label: "Separate",
    tone: "success",
    means:
      "A sign-in there counts as you, and you said that each agent there has a user or a container of its own. It's Open again once another agent gets in there, until you say so again. An agent's word is never enough to call it this.",
  },
  guarded: {
    label: "Guarded",
    tone: "info",
    means:
      "No sign-in there counts as you. A call without an agent's name is Unnamed, an agent with what you picked. You make a machine Guarded on its page, or by connecting it as Unnamed.",
  },
};

/**
 * The badge next to a machine. Open is a warning only once an agent is there:
 * while nobody but the owner is on a machine, their sign-in counting as them
 * is nothing to warn about.
 */
export const badgeOf = (
  kind: MachineKind,
  agents: number,
): { label: string; tone: BadgeProps["tone"] } => ({
  label: KIND[kind].label,
  tone: kind === "open" && agents === 0 ? "neutral" : KIND[kind].tone,
});
