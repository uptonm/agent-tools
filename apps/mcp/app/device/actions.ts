"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import {
  answerMachineRequest,
  findMachineRequest,
  readCode,
} from "../../db/machine-requests";
import type { Problem } from "./problems";

const showProblem = (problem: Problem): never =>
  redirect(`/device?problem=${problem}`);

/** Looks up what asks with the code that the owner typed, or says that they see on their machine. */
export async function findRequest(form: FormData) {
  const userId = await requireOwner();
  const code = readCode(String(form.get("code")));
  if (!code) return showProblem("incomplete");
  const request = await findMachineRequest(userId, code);
  if (typeof request === "string") return showProblem(request);
  if (form.get("matches") === "no") {
    await answerMachineRequest(userId, request.id, "denied");
  }
  redirect(`/device?request=${request.id}`);
}

/** The page then shows what became of it, also when it was answered before. */
export async function answerRequest(form: FormData) {
  const userId = await requireOwner();
  const id = z.uuid().parse(form.get("id"));
  const answer = z.enum(["connected", "denied"]).parse(form.get("answer"));
  await answerMachineRequest(userId, id, answer);
  redirect(`/device?request=${id}`);
}
