"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Makes the page again, once. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => router.refresh(), [router]);
  return null;
}
