"use server";

import { ToolError, type Values } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { requireOwner } from "../../auth/clerk";
import { findConnector } from "../../check-connector";
import { readServerApp, saveServerApp } from "../../db/server-apps";
import { fileInputOf } from "./file-input";

export interface Attempt {
  /** What was typed and isn't secret, so it doesn't have to be typed again. */
  typed: Values;
  problem?: string;
}

/** A file wins over the box next to it. */
async function readField(form: FormData, key: string): Promise<string> {
  const file = form.get(fileInputOf(key));
  const text = file instanceof File ? await file.text() : "";
  return text.trim() || String(form.get(key) ?? "").trim();
}

/** Saves the server's app once the service accepts it. Until then the old one stays. */
export async function saveApp(_: Attempt, form: FormData): Promise<Attempt> {
  await requireOwner();
  const connector = findConnector(form.get("service"));
  const app = connector?.connection?.app;
  if (!connector || !app) throw new Error("No such app.");

  const { service } = connector;
  // An empty field keeps what is saved. Unreadable values must not stop a new app.
  const values: Record<string, string> = {
    ...(await readServerApp(service).catch(() => undefined)),
  };
  const typed: Record<string, string> = {};
  for (const [key, { kind }] of Object.entries(app.fields)) {
    const value = await readField(form, key);
    if (!value) continue;
    values[key] = value;
    if (kind !== "secret") typed[key] = value;
  }
  const missing = Object.entries(app.fields).filter(
    ([key, { required }]) => required && !values[key],
  );
  if (missing.length > 0) {
    const names = missing.map(([, { label }]) => label).join(" and ");
    return { typed, problem: `Add the ${names}.` };
  }
  try {
    await app.check(values);
  } catch (error) {
    if (error instanceof ToolError) return { typed, problem: error.message };
    throw error;
  }
  await saveServerApp(service, values);
  revalidatePath("/server-setup");
  return { typed: {} };
}
