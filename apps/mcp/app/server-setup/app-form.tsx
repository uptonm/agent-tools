"use client";

import type { ConnectorFields } from "@agent-tools/internal";
import { useActionState } from "react";
import { fileInputOf } from "./file-input";
import { saveApp } from "./save-app";

interface Props {
  service: string;
  fields: ConnectorFields;
  isSaved: boolean;
}

/** For an app that exists already. Usable from a phone, where a key is a downloaded file. */
export function AppForm({ service, fields, isSaved }: Props) {
  const [attempt, submit, isPending] = useActionState(saveApp, { typed: {} });
  const keep = isSaved ? "Leave empty to keep" : undefined;
  return (
    <form action={submit}>
      <input type="hidden" name="service" value={service} />
      {Object.entries(fields).map(([key, field]) => (
        <p key={key}>
          {field.isFile ? (
            <>
              <label>
                {field.label}, as a file{" "}
                {/* No `accept`: phones then refuse to pick a .pem file. */}
                <input type="file" name={fileInputOf(key)} />
              </label>{" "}
              <label>
                or pasted{" "}
                <textarea
                  name={key}
                  rows={3}
                  placeholder={keep}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                />
              </label>
            </>
          ) : (
            <label>
              {field.label}{" "}
              <input
                type={field.kind === "secret" ? "password" : "text"}
                name={key}
                defaultValue={attempt.typed[key]}
                placeholder={keep}
                autoComplete="off"
              />
            </label>
          )}{" "}
          <small>{field.help}</small>
        </p>
      ))}
      <button type="submit" disabled={isPending}>
        Check and save
      </button>
      {attempt.problem && <p role="alert">Not saved. {attempt.problem}</p>}
    </form>
  );
}
