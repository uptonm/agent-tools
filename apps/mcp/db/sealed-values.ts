import { seal, unseal, type Values } from "@agent-tools/internal";
import { z } from "zod";
import { settings } from "../server/settings";

const valuesSchema = z.record(z.string(), z.string());

/** Several values that belong together, encrypted as one. Only the same `label` opens them. */
export const sealValues = (label: string, values: Values): string =>
  seal(settings().KEY_ENCRYPTION_KEY, label, JSON.stringify(values));

export const openValues = (label: string, sealed: string): Values =>
  valuesSchema.parse(
    JSON.parse(unseal(settings().KEY_ENCRYPTION_KEY, label, sealed)),
  );
