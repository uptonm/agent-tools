import type { ReactNode } from "react";
import { requireOwner } from "../../auth/clerk";
import { type LivePageName, moduleVersion } from "../../db/page-versions";
import { pageVersion } from "../../decisions/look";
import { PageVersion } from "../../frame/freshness";

type Page = LivePageName | "approvals" | "tasks";

/** Capture a version before reading the page, so a concurrent write is seen on
 * the next check even if it came between the page's individual reads. */
async function renderLivePage<Props extends unknown[]>(
  page: Page,
  render: (...props: Props) => ReactNode | Promise<ReactNode>,
  source: string | undefined,
  ...props: Props
) {
  const owner = await requireOwner();
  const startedAt = Date.now();
  const version = await (page === "tasks" || page === "approvals"
    ? pageVersion(owner, page)
    : moduleVersion(owner, page)
  ).catch(() => "");
  return (
    <>
      {await render(...props)}
      <PageVersion {...{ page, version, startedAt, source }} />
    </>
  );
}

export function livePage<Props extends unknown[]>(
  page: Page,
  render: (...props: Props) => ReactNode | Promise<ReactNode>,
  source?: string,
) {
  return (renderLivePage<Props>).bind(null, page, render, source);
}
