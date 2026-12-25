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
import { agentPathOf, pathOf, readNext } from "./next-step";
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

/** The page then shows what became of it, also when it was answered before. */
export async function answerRequest(form: FormData) {
  const userId = await requireOwner();
  const id = z.uuid().parse(form.get("id"));
  const answer = z.enum(["connected", "denied"]).parse(form.get("answer"));
  await answerMachineRequest(userId, id, answer);
  redirect(pathOf(id, readNext(form.get("for"))));
}
