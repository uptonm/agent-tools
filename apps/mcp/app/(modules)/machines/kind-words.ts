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
      "Whatever uses your sign-in there counts as you, and nothing says that its agents are kept apart. Every machine is Open for now.",
  },
  separate: {
    label: "Separate",
    tone: "success",
    means:
      "Each agent there has a user or a container of its own, and none can become root. Only you can call a machine that, and you can't yet. An agent's word is never enough.",
  },
};
