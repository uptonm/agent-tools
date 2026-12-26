import { SkeletonRows } from "@agent-tools/design-kit";
import { Page } from "./page";
import { PageHeader } from "./page-header";

export function PageSkeleton() {
  return (
    <Page>
      <div role="status">
        <span className="ls-sr">Loading…</span>
        <SkeletonRows rows={5} />
      </div>
    </Page>
  );
}

export function LoadingPage({ title }: { title: string }) {
  return (
    <div data-page-loading>
      <PageHeader title={title} />
      <PageSkeleton />
    </div>
  );
}
