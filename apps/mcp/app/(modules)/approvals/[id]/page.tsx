import { notFound } from "next/navigation";
import { z } from "zod";
import { actionOf } from "../../../../approvals/look";
import { requireOwner } from "../../../../auth/clerk";
import { findShownTool, titleShown } from "../../../../calls/run-tool";
import { readRequest } from "../../../../db/approvals";
import { findTitle } from "../../../../decisions/look";
import { quoted } from "../../../../notify/quoted";
import { notSavedIn } from "../decisions/outcome";
import { Inbox } from "../inbox";
import { NOT_RUN, type NotRun } from "../outcome";

/** As much of an agent's words as a tab has room for. */
const ACTION_CHARACTERS = 60;

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const idIn = async (params: Props["params"]) =>
  z
    .uuid()
    .safeParse((await params).id)
    .data?.toLowerCase();

/** What it's about. This page can open by itself, and then a screen reader says its title. */
export async function generateMetadata({ params }: Props) {
  const userId = await requireOwner();
  const id = await idIn(params);
  const request = id && (await readRequest(userId, id));
  if (request) {
    const { service, tool } = request;
    const action = actionOf(request, (await findShownTool(tool))?.tool);
    const about = action ? ` ${quoted(action, ACTION_CHARACTERS)}` : "";
    return { title: `${await titleShown(service, tool)}${about}` };
  }
  return { title: (id && (await findTitle(userId, id))) || "Request" };
}

/** One request or decision, with an address of its own. Opening it decides nothing. */
export default async function RequestPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const id = await idIn(params);
  if (!id) notFound();
  const { notRun, notSaved, answered, type } = await searchParams;
  return (
    <Inbox
      userId={userId}
      chosen={id}
      filter={typeof type === "string" ? type : undefined}
      justAnswered={z.uuid().safeParse(answered).data}
      notRun={Object.keys(NOT_RUN).find((why): why is NotRun => why === notRun)}
      notSaved={notSavedIn(notSaved)}
    />
  );
}
