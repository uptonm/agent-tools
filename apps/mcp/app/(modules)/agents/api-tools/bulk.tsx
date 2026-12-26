"use client";

import { Select } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { SubmitButton } from "../../../../design/submit-button";
import { COLUMNS, SETTINGS } from "../permission-words";
import { setApiPermission } from "./action";
import styles from "./view.module.css";

export function ApiBulk({ id, children }: { id: string; children: ReactNode }) {
  const [column, setColumn] = useState("reads");
  const [setting, setSetting] = useState("off");
  return (
    <form id={id} action={setApiPermission} className={styles.bulk}>
      {children}
      <input type="hidden" name="column" value={column} />
      <input type="hidden" name="setting" value={setting} />
      <div className={styles.sentence}>
        <div className={styles.phrase}>
          <span>Set</span>
          <Select
            aria-label={`Column, ${COLUMNS.find((choice) => choice.column === column)?.label}`}
            options={COLUMNS.map(({ label, column }) => ({
              label,
              value: column,
            }))}
            value={column}
            onChange={setColumn}
          />
        </div>
        <div className={styles.phrase}>
          <span>of the selected groups to</span>
          <Select
            aria-label={`Permission, ${SETTINGS.find((choice) => choice.value === setting)?.label}`}
            options={SETTINGS.map(({ label, value }) => ({ label, value }))}
            value={setting}
            onChange={setSetting}
          />
        </div>
      </div>
      <SubmitButton variant="secondary" size="sm">
        Apply settings
      </SubmitButton>
    </form>
  );
}
