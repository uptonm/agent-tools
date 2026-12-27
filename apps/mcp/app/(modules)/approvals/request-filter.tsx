"use client";

import { Select } from "@agent-tools/design-kit";
import Form from "next/form";
import { useRef } from "react";

export function RequestFilter({ value }: { value: string }) {
  const selection = useRef<HTMLInputElement>(null);
  return (
    <Form action="/approvals" prefetch={false}>
      <input type="hidden" name="view" value="requests" />
      <input type="hidden" name="type" ref={selection} defaultValue={value} />
      <Select
        aria-label="Request type"
        value={value}
        options={[
          { value: "", label: "All types" },
          { value: "access", label: "Access requests" },
          { value: "calls", label: "Tool calls" },
          { value: "questions", label: "Questions" },
          { value: "actions", label: "Action requests" },
          { value: "notices", label: "Notices" },
          { value: "decisions", label: "Other decisions" },
        ]}
        onChange={(type) => {
          if (!selection.current) return;
          selection.current.value = type;
          selection.current.form?.requestSubmit();
        }}
      />
    </Form>
  );
}
