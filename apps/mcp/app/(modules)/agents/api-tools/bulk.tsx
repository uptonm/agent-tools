"use client";

import { Select } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { SubmitButton } from "../../../../design/submit-button";
import { SETTINGS } from "../permission-words";
import { setApiPermission } from "./action";
import styles from "./view.module.css";

export function ApiBulk({ id, children }: { id: string; children: ReactNode }) {
  const [column, setColumn] = useState("reads");
  const [setting, setSetting] = useState("off");
  return (
    <form id={id} action={setApiPermission} className={styles.controls}>
      {children}
      <input type="hidden" name="column" value={column} />
      <input type="hidden" name="setting" value={setting} />
      <Select
        options={[
          { label: "Reads", value: "reads" },
          { label: "Writes", value: "writes" },
        ]}
        value={column}
        onChange={setColumn}
      />
      <Select
        options={SETTINGS.map(({ label, value }) => ({ label, value }))}
        value={setting}
        onChange={setSetting}
      />
      <SubmitButton variant="secondary" size="sm">
        Set selected groups
      </SubmitButton>
    </form>
  );
}
