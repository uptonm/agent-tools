import { type Address, REACH } from "./reach";

/** The addresses that the table gives to no agent, whatever it's allowed. */
export type OwnersOnly = {
  [At in Address]: (typeof REACH)[At]["allowed"] extends "no" ? At : never;
}[Address];

/**
 * What only the owner's own sign-in can do, in words for the owner. Once they
 * make their sign-in on a machine count as "Unnamed", it's an agent's, and
 * they lose these there themselves. So the page says each before they press,
 * and the CLI says the same when it's refused later. Whatever calls without a
 * name there reads that refusal, an agent too: so it names where the thing is
 * done instead, and never how a sign-in counts as the owner again.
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
  "POST /api/daemons": {
    cant: "Enroll, list or revoke daemons.",
    refusal: () => "Only the owner can manage daemons.",
  },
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
