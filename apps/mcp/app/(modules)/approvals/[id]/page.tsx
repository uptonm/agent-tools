import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { notSavedIn } from "../decisions/outcome";
import { Inbox } from "../inbox";
import { NOT_RUN, type NotRun } from "../outcome";

export const metadata = { title: "Request" };

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One request or decision, with an address of its own. Opening it decides nothing. */
export default async function RequestPage({ params, searchParams }: Props) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).id);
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
