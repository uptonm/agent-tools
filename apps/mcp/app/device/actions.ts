"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import {
  answerMachineRequest,
  denyAgentRequest,
  findMachineRequest,
} from "../../db/machine-requests";
import { readCode } from "../../server/machine-code";
import { WHOSE } from "./counts-as";
import { agentPathOf, changedPathOf, pathOf, readNext } from "./next-step";
import type { Tried } from "./problems";

/** Looks up what asks with the code that the owner typed, or says that they see on their machine. */
export async function findRequest(_: Tried, form: FormData): Promise<Tried> {
  const userId = await requireOwner();
  const typed = String(form.get("code")).slice(0, 20);
  const code = readCode(typed);
  if (!code) return { code: typed, problem: "incomplete" };
  const request = await findMachineRequest(userId, code);
  if (typeof request === "string") return { code, problem: request };
  if (form.get("matches") === "no") {
    await answerMachineRequest(userId, request.id, "denied");
    await denyAgentRequest(request.id);
  }
  // An agent is let in on a page of its own, with what the owner picks for it.
  if (request.isAgent) redirect(agentPathOf(request.id));
  redirect(pathOf(request.id, readNext(form.get("for"))));
}

/**
 * The page then shows what became of it, also when it was answered before.
 *
 * A machine that's connected is "Unnamed" unless the owner picked "Count it as
 * me". The sign-in that Home Connection runs with never meets that pick: it's
 * only good for Home Connection from the start, whatever else the form says.
 *
 * One that's connected as "Unnamed" gets what the page said it gets. If the
 * Unnamed on that machine is another by now, or a new one, nothing is
 * connected, and the question is shown again.
 */
export async function answerRequest(form: FormData) {
  const userId = await requireOwner();
  const id = z.uuid().parse(form.get("id"));
  const answer = z.enum(["connected", "denied"]).parse(form.get("answer"));
  const next = readNext(form.get("for"));
  const whose = z.enum(WHOSE).catch("unnamed").parse(form.get("as"));
  // The Unnamed that the page showed on that machine. Without one, it said that the sign-in starts with every tool off.
  const joins = z.uuid().nullable().catch(null).parse(form.get("joins"));
  const outcome = await answerMachineRequest(
    userId,
    id,
    answer === "denied" ? "denied" : next ? "homeConnection" : whose,
    joins,
  );
  redirect(outcome === "changed" ? changedPathOf(id, next) : pathOf(id, next));
}
