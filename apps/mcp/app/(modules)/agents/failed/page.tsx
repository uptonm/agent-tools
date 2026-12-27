import { notFound } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { listRefusals } from "../../../../db/agents";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { Refused } from "../refused";

export const metadata = { title: "Failed sign-in" };

export default async function FailedSignIn({
  searchParams,
}: {
  searchParams: Promise<{ client?: string }>;
}) {
  const userId = await requireOwner();
  const { client } = await searchParams;
  const refusal = (await listRefusals(userId)).find(
    (row) => row.clientId === client,
  );
  if (!refusal) notFound();
  return (
    <>
      <PageHeader
        title="Failed sign-in"
        parents={[{ label: "Agents", href: "/agents" }]}
      />
      <Page>
        <Refused refusal={refusal} />
      </Page>
    </>
  );
}
