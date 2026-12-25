import type { BadgeProps } from "@agent-tools/design-kit";
import type { MachineKind } from "../../../sign-ins/kind";

/** The word for each kind of machine, and what it means in one line. */
export const KIND: Record<
  MachineKind,
  { label: string; tone: BadgeProps["tone"]; means: string }
> = {
  separate: {
    label: "Separate",
    tone: "success",
    means:
      "Each agent there says it has a user or a container of its own, and its CLI found no way to your sign-in.",
  },
  open: {
    label: "Open",
    tone: "warning",
    means:
      "Everything there counts as you, or its agents aren't kept apart from you.",
  },
};
