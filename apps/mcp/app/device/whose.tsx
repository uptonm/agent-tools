"use client";

import { RadioGroup } from "@agent-tools/design-kit";
import { useState } from "react";
import { Gets, linesFor, type Whose } from "./counts-as";

/**
 * Whose a new sign-in is: "Unnamed" unless the owner picks "Count it as me".
 * Without scripts nothing can be picked, and it stays Unnamed. `form` is the
 * ID of the form that the answer is sent with.
 */
export function WhoseSignIn({
  form,
  hasUnnamed,
}: {
  form: string;
  /** Whether that machine has an Unnamed already, which this one would join. */
  hasUnnamed: boolean;
}) {
  const [whose, setWhose] = useState<Whose>("unnamed");
  return (
    <>
      <RadioGroup
        cards
        label="What this sign-in counts as"
        options={[
          {
            value: "unnamed",
            label: "Unnamed",
            help: "Not as you. Right for a machine where agents run: one that reads this sign-in gets no more than you pick for Unnamed.",
          },
          {
            value: "owner",
            label: "Count it as me",
            help: "Everything, as you, without asking. An agent on that machine that can read this sign-in can then do all that you can.",
          },
        ]}
        value={whose}
        onChange={(value) => setWhose(value === "owner" ? "owner" : "unnamed")}
      />
      <input type="hidden" name="as" value={whose} form={form} />
      <Gets lines={linesFor(whose, hasUnnamed)} />
    </>
  );
}
