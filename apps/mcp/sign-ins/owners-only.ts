import { type Address, REACH } from "./reach";

/** The addresses that the table gives to no agent, whatever it's allowed. */
export type OwnersOnly = {
  [At in Address]: (typeof REACH)[At]["allowed"] extends "no" ? At : never;
}[Address];

/**
 * What only the owner's own sign-in can do, in words for the owner. Once they
 * make their sign-in on a machine count as "Unnamed", it's an agent's, and
 * they lose these there themselves. So the page says each before they press,
 * and the CLI says the same when it's refused later: a person at their own
 * laptop reads this, not an agent.
 *
 * One for each such address, so a new one that's only for the owner can't be
 * added to the table without its words.
 */
export const OWNERS_ONLY: Record<
  OwnersOnly,
  {
    /** On the page, after "From this machine, you can no longer". */
    readonly cant: string;
    /** In the CLI, after it said that the sign-in counts as Unnamed. */
    readonly refusal: (app: string) => string;
  }
> = {
  "POST /api/tools/[name]/answer": {
    cant: "Answer a tool's question in the terminal. It comes to Approvals, as for an agent.",
    refusal: (app) =>
      `So a tool's question can't be answered in the terminal here. Answer it at ${app}/approvals`,
  },
  "GET /api/connectors": {
    cant: "Check your connectors with agent-tools status. The Connectors page shows the same.",
    refusal: (app) =>
      `So it can't check your connectors. They're at ${app}/connectors`,
  },
  "POST /api/home-box/token": {
    cant: "Run agent-tools serve by hand. Home Connection that's installed there has a sign-in of its own, and goes on.",
    refusal: () => "So it can't run Home Connection.",
  },
  "GET /api/home-box/status": {
    cant: "Install, check or remove Home Connection with agent-tools home-connection.",
    refusal: () => "So it can't set up or check Home Connection.",
  },
};

/** The same addresses, as the table has them. */
export const ownersOnly = (): OwnersOnly[] =>
  (Object.keys(REACH) as Address[]).filter(
    (address): address is OwnersOnly => REACH[address].allowed === "no",
  );

/** How the owner gets a sign-in there that counts as them again. Nothing else does that. */
export const COUNT_AS_ME = `To count as you on this machine again, run agent-tools login and pick "Count it as me".`;
