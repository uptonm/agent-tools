"use client";

import { Checkbox } from "@agent-tools/design-kit";
import { useState } from "react";
import { SubmitButton } from "../../../design/submit-button";
import styles from "./[...place]/review.module.css";

export function ReadDiff({ label = "Accept change" }: { label?: string }) {
  const [read, setRead] = useState(false);
  return (
    <>
      <input type="hidden" name="read" value={read ? "yes" : ""} />
      <div className={styles.read}>
        <Checkbox label="I read the diff" checked={read} onChange={setRead} />
      </div>
      <SubmitButton
        size="md"
        variant="primary"
        disabled={!read}
        working="Accepting…"
      >
        {label}
      </SubmitButton>
    </>
  );
}
