"use client";

import { Dialog } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";

export function ChangeDialog({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Dialog
      title={title}
      onClose={() => router.replace("/home-connection", { scroll: false })}
    >
      {children}
    </Dialog>
  );
}
