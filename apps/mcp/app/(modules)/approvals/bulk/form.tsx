"use client";

import {
  Button,
  Field,
  InlineAlert,
  Select,
  TextArea,
  TextField,
} from "@agent-tools/design-kit";
import { useActionState, useState } from "react";
import { bulkWithdraw } from "./actions";
import styles from "./form.module.css";

export function BulkForm() {
  const [state, submit, busy] = useActionState(bulkWithdraw, {});
  const [plan, setPlan] = useState("");
  const [requester, setRequester] = useState("");
  const [reason, setReason] = useState("");
  const { preview, proof, results, error } = state;
  return (
    <div className={styles.form}>
      {error && <InlineAlert tone="warning">{error}</InlineAlert>}
      {results && (
        <section aria-label="Withdrawal results">
          <h2>Withdrawal results</h2>
          <ul>
            {results.map(({ id, plan, status }) => (
              <li key={id}>
                <a href={`/approvals/${id}`}>{plan}</a> · {status}
              </li>
            ))}
          </ul>
        </section>
      )}
      {preview ? (
        <form action={submit} className={styles.form}>
          <h2>Withdraw {preview.items.length} waiting plan requests?</h2>
          <p>{preview.reason}</p>
          <ul>
            {preview.items.map(({ id, plan, requester, address }) => (
              <li key={id}>
                <a href={`/approvals/${id}`}>{plan}</a>
                <div>
                  {requester}
                  {address && <> · {address}</>}
                </div>
                <code>{id}</code>
              </li>
            ))}
          </ul>
          <input type="hidden" name="preview" value={JSON.stringify(preview)} />
          <input type="hidden" name="proof" value={proof} />
          <div>
            <Button type="submit" disabled={busy}>
              Confirm withdrawal
            </Button>
          </div>
          <div>
            <Button href="/approvals/bulk" variant="ghost">
              Start a new preview
            </Button>
          </div>
        </form>
      ) : (
        <form action={submit} className={styles.form}>
          <Field label="Request kind">
            <Select
              options={[{ value: "start-plan", label: "Start plan" }]}
              value="start-plan"
            />
          </Field>
          <input type="hidden" name="kind" value="start-plan" />
          <Field label="Plan name or ID" optional>
            <TextField
              value={plan}
              onChange={(event) => setPlan(event.currentTarget.value)}
            />
          </Field>
          <input type="hidden" name="plan" value={plan} />
          <Field label="Requester address" optional>
            <TextField
              value={requester}
              onChange={(event) => setRequester(event.currentTarget.value)}
            />
          </Field>
          <input type="hidden" name="requester" value={requester} />
          <Field label="Reason">
            <TextArea
              value={reason}
              onChange={(event) => setReason(event.currentTarget.value)}
            />
          </Field>
          <input type="hidden" name="reason" value={reason} />
          <div>
            <Button type="submit" disabled={busy}>
              Preview withdrawals
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
