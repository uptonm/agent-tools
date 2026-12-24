import { EmptyState } from "@agent-tools/design-kit";
import { PageHeader } from "../../design/page-header";

/** For something that isn't there any more, such as an agent. The navigation stays. */
export default function NotFound() {
  return (
    <>
      <PageHeader title="Not found" />
      <EmptyState page icon="compass" title="That isn't here">
        It may have been removed, or the address is wrong.
      </EmptyState>
    </>
  );
}
