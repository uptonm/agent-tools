import type { ReactNode } from "react";
import { requireOwner } from "../../auth/clerk";
import { PageVersion } from "../../frame/freshness";

import { checkGitHub } from "./specs/check-source";
import { type PageName, visibleVersion } from "./version";

/** Capture a version before reading the page, so a concurrent write is seen on
 * the next check even if it came between the page's individual reads. */
async function renderLivePage<Props extends unknown[]>(
  page: PageName,
  render: (...props: Props) => ReactNode | Promise<ReactNode>,
  source: string | undefined,
  ...props: Props
) {
  const owner = await requireOwner();
  const startedAt = Date.now();
  const version = await visibleVersion(owner, page).catch(() => "");
  return (
    <>
      {await render(...props)}
      <PageVersion
        {...{ page, version, startedAt, source }}
        checkGitHub={page === "specs" ? checkGitHub : undefined}
      />
    </>
  );
}

export function livePage<Props extends unknown[]>(
  page: PageName,
  render: (...props: Props) => ReactNode | Promise<ReactNode>,
  source?: string,
) {
  return (renderLivePage<Props>).bind(null, page, render, source);
}
