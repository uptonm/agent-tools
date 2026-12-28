import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../../auth/clerk";
import { PageHeader } from "../../../../design/page-header";
import { BulkForm } from "./form";

export const metadata = { title: "Withdraw plan requests" };

export default async function BulkPage() {
  await requireOwner();
  return (
    <>
      <PageHeader title="Withdraw plan requests">
        <Button href="/approvals" variant="ghost">
          Approvals
        </Button>
      </PageHeader>
      <BulkForm />
    </>
  );
}
