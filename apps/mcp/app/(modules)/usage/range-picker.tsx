"use client";

import { Button, Popover } from "@agent-tools/design-kit";
import { useRouter } from "next/navigation";
import { type UsageSelection, usageHref } from "../../../usage/selection";
import styles from "./page.module.css";

export function RangePicker({ selection }: { selection: UsageSelection }) {
  const router = useRouter();
  return (
    <Popover
      label="Date range"
      align="end"
      width={172}
      trigger={
        <Button
          icon="calendar"
          variant="ghost"
          iconEnd="chevron-down"
          size="sm"
        >
          Last {selection.days} days
        </Button>
      }
    >
      {(close: () => void) => (
        <div className={styles.rangeOptions}>
          {([7, 30] as const).map((days) => (
            <Button
              key={days}
              block
              size="sm"
              icon={days === selection.days ? "check" : undefined}
              aria-pressed={days === selection.days}
              variant="ghost"
              onClick={() => {
                close();
                router.push(usageHref({ ...selection, days }), {
                  scroll: false,
                });
              }}
            >
              Last {days} days
            </Button>
          ))}
        </div>
      )}
    </Popover>
  );
}
