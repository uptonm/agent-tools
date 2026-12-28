import { notFound } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { listRefusals } from "../../../../db/agents";
import { PageHeader } from "../../../../design/page-header";
import { livePage } from "../../live-page";
import { Refused } from "../refused";
import { AgentWorkspace } from "../sections";

export const metadata = { title: "Failed sign-in" };

async function FailedSignIn({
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
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      <AgentWorkspace>
        <Refused refusal={refusal} />
      </AgentWorkspace>
    </>
  );
}

export default livePage("agents", FailedSignIn);
