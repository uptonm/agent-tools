import { ToolError } from "@agent-tools/internal";
import type { GoogleServers } from "../../servers/client";
import { addressIn, type Mail, ownAddresses } from "../../servers/mail";

/**
 * Who gets the answer to a mail. Worked out here and not by Google, so the
 * owner sees exactly these before they approve. An answer to a mail of their
 * own goes to whom that one went to.
 */
export async function replyRecipients(
  google: GoogleServers,
  mail: Mail,
  asked: { all: boolean; to?: string[] | undefined; cc?: string[] | undefined },
): Promise<{ to: string[]; cc: string[] | undefined }> {
  const isOwn = mail.labelIds.includes("SENT");
  const from = isOwn ? mail.toRecipients : [mail.sender];
  const to = from.filter(Boolean).map(addressIn);
  const cc: string[] = [];
  if (asked.all && !(asked.to && asked.cc)) {
    const own = new Set(await ownAddresses(google));
    const others = (all: string[]) =>
      all
        .map(addressIn)
        .filter((each) => !own.has(each) && ![...to, ...cc].includes(each));
    if (!isOwn) to.push(...others(mail.toRecipients));
    cc.push(...others(mail.ccRecipients));
  }
  const all = { to: asked.to ?? to, cc: asked.cc ?? cc };
  if (all.to.length === 0) {
    throw new ToolError(
      "invalid_input",
      "Google doesn't say who sent this mail. Say who gets the answer with to.",
    );
  }
  return { to: all.to, cc: all.cc.length > 0 ? all.cc : undefined };
}
