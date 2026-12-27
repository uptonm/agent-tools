"use client";

import { Button } from "@agent-tools/design-kit";
import { useState, useTransition } from "react";
import { Name } from "../../untrusted";
import { test } from "./actions";
import styles from "./log.module.css";

export const deviceOutcome = {
  sent: "Delivered",
  ended: "Subscription expired",
  failed: "Push unavailable",
} as const;

export function TestButton({ inline = false }: { inline?: boolean }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof test>>>();
  const [error, setError] = useState(false);
  const [busy, start] = useTransition();

  return (
    <>
      <Button
        variant="raised"
        size="sm"
        loading={busy}
        onClick={() =>
          start(async () => {
            setResult(undefined);
            setError(false);
            try {
              setResult(await test());
            } catch {
              setError(true);
            }
          })
        }
      >
        Send a test
      </Button>
      {(result || error) && (
        <div
          className={inline ? styles.inlineResult : styles.testResult}
          role="status"
        >
          {error ? "The test couldn't be sent. Try again." : result?.summary}
          {result && (
            <ul>
              {result.deliveries.map(({ id, name, result }) => (
                <li key={id}>
                  <Name text={name} /> · {deviceOutcome[result]}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
