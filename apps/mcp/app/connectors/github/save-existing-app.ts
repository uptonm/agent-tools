"use server";

import { checkApp } from "@agent-tools/github";
import { ToolError } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { saveApp } from "./save-app";

const formSchema = z.object({
  appId: z.string().trim().regex(/^\d+$/, "The App ID is a number."),
  pastedKey: z.string().trim(),
  keyFile: z.instanceof(File).optional(),
});

export interface Attempt {
  /** What was typed, so it doesn't have to be typed again. The key is never sent back. */
  appId?: string;
  problem?: string;
}

/** Saves an App only once GitHub accepts it. Until then the old one stays. */
export async function saveExistingApp(
  _: Attempt,
  form: FormData,
): Promise<Attempt> {
  const userId = await requireOwner();
  const parsed = formSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return {
      problem: parsed.error.issues.map((each) => each.message).join(" "),
    };
  }
  const { appId, pastedKey, keyFile } = parsed.data;
  const privateKey = pastedKey || (await keyFile?.text())?.trim();
  if (!privateKey) {
    return { appId, problem: "Choose the key's file, or paste it." };
  }
  try {
    await checkApp({ appId, privateKey });
  } catch (error) {
    if (error instanceof ToolError) return { appId, problem: error.message };
    throw error;
  }
  await saveApp(userId, { appId, privateKey });
  revalidatePath("/connectors");
  return { appId };
}
