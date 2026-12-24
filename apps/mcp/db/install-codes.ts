import { randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { installCodes } from "./schema/machines";

export const INSTALL_CODE_MINUTES = 10;

/** A code that downloads the CLI once. Too long to guess, and this is the only time it can be seen. */
export async function createInstallCode(): Promise<string> {
  const code = randomBytes(20).toString("hex");
  await db().delete(installCodes).where(lt(installCodes.expiresAt, new Date()));
  await db()
    .insert(installCodes)
    .values({
      codeHash: hashOf(code),
      expiresAt: new Date(Date.now() + INSTALL_CODE_MINUTES * 60_000),
    });
  return code;
}

const isGood = (code: string) =>
  and(
    eq(installCodes.codeHash, hashOf(code)),
    gt(installCodes.expiresAt, new Date()),
  );

/** Whether a code still works. Only `spendInstallCode` decides who gets something for it. */
export const isInstallCode = async (code: string): Promise<boolean> =>
  (await db().$count(installCodes, isGood(code))) === 1;

/** Uses a code up. False when it's wrong, used or expired. Of several at once, only one gets true. */
export async function spendInstallCode(code: string): Promise<boolean> {
  const used = await db()
    .delete(installCodes)
    .where(isGood(code))
    .returning({ expiresAt: installCodes.expiresAt });
  return used.length === 1;
}
