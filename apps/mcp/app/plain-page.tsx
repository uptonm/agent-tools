import type { ReactNode } from "react";
import { PageHeader } from "../design/page-header";
import "./plain.css";

/** For the pages that don't have their new design yet. Goes away with the last one. */
export function PlainPage({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <>
      <PageHeader title={title} />
      <div className="plain">{children}</div>
    </>
  );
}
