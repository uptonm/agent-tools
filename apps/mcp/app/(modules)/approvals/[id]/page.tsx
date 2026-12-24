import { connectors } from "@agent-tools/catalog";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { findToolIn } from "../../../../calls/run-tool";
import { readRequest } from "../../../../db/approvals";
import { readDecision } from "../../../../db/decisions";
import { quoted } from "../../../../notify/quoted";
import { titleOf } from "../../../../services/words";
import { notSavedIn } from "../decisions/outcome";
import { Inbox } from "../inbox";
import { actionOf } from "../inputs";
import { NOT_RUN, type NotRun } from "../outcome";

/** As much of an agent's words as a tab has room for. */
const ACTION_CHARACTERS = 60;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const idIn = async (params: Props["params"]) =>
  z.uuid().safeParse((await params).id).data;

/** What it's about. This page can open by itself, and then a screen reader says its title. */
export async function generateMetadata({ params }: Props) {
  const userId = await requireOwner();
  const id = await idIn(params);
  const request = id && (await readRequest(userId, id));
  if (request) {
    const { service, tool } = request;
    const action = actionOf(request, findToolIn(connectors, tool)?.tool);
    const about = action ? ` ${quoted(action, ACTION_CHARACTERS)}` : "";
    return { title: `${titleOf(service, tool)}${about}` };
  }
  const decision = id && (await readDecision(userId, id));
  return { title: decision ? decision.title : "Request" };
}

/** One request or decision, with an address of its own. Opening it decides nothing. */
export default async function RequestPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const id = await idIn(params);
  if (!id) notFound();
  const { notRun, notSaved } = await searchParams;
  return (
    <Inbox
      userId={userId}
      chosen={id}
      notRun={Object.keys(NOT_RUN).find((why): why is NotRun => why === notRun)}
      notSaved={notSavedIn(notSaved)}
    />
  );
}
