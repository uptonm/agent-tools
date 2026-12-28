"use client";

import { Button } from "@agent-tools/design-kit";
import { useState, useTransition } from "react";
import { deviceOutcome } from "../../../notify/log-entries";
import { durationOf } from "../../../server/time";
import { Name } from "../../untrusted";
import { test } from "./actions";
import styles from "./log.module.css";

export function TestButton({
  inline = false,
  disabled = false,
}: {
  inline?: boolean;
  disabled?: boolean;
}) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof test>>>();
  const [error, setError] = useState(false);
  const [busy, start] = useTransition();

  return (
    <>
      <Button
        variant="raised"
        size="sm"
        disabled={disabled}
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
          <p>
            {error ? "The test couldn't be sent. Try again." : result?.summary}
          </p>
          {result && (
            <ul>
              {result.deliveries.map(({ id, name, result, elapsedMs }) => (
                <li key={id} data-result={result}>
                  <Name text={name} />
                  <span>
                    {deviceOutcome[result]}
                    {elapsedMs !== undefined && ` · ${durationOf(elapsedMs)}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
