import { ToolError } from "@agent-tools/internal";
import { type Account, findAccount } from "../../look/present";
import { USER, USER_FOLDER } from "../../names";
import { runSystem } from "../../system-program";
import { note } from "../notes";

/** The user that the service runs as. Throws when there's none. */
export async function getAccount(): Promise<Account> {
  const account = await findAccount();
  // Whatever is there, nothing may run as root because of it.
  if (account && account.uid > 0 && account.folder === USER_FOLDER) {
    return account;
  }
  throw new ToolError("internal", `There's no user ${USER} for the service.`);
}

export async function makeUser(): Promise<string> {
  if (!(await findAccount())) {
    await note({ user: {} });
    await runSystem("/usr/sbin/useradd", [
      "--system",
      "--create-home",
      ...["--home-dir", USER_FOLDER],
      // Nobody signs in as it.
      ...["--shell", "/usr/sbin/nologin"],
      USER,
    ]);
  }
  const { uid, gid } = await getAccount();
  await note({ user: { uid } });
  // Also when the first run stopped between the two. Nobody else can read the sign-in.
  await runSystem("/usr/bin/install", [
    "--directory",
    "--mode=700",
    `--owner=${uid}`,
    `--group=${gid}`,
    USER_FOLDER,
  ]);
  return `The user ${USER}`;
}
