"use client";

import {
  AppIconTile,
  Button,
  Icon,
  InlineAlert,
  ListRow,
} from "@agent-tools/design-kit";
import { useState } from "react";
import type { Permissions } from "../../../access/permissions";
import { TextField } from "../../../design/field";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";
import { ServiceTile } from "../../../services/service-tile";
import { saveAsPreset, startOver } from "./actions";
import styles from "./agent-presets.module.css";
import type { ApiPreset, ShownPreset } from "./api-preset";
import { ApiPresetRows } from "./api-preset-rows";
import { differencesIn } from "./differences";
import type { PermissionItem } from "./permission-rows";
import { changedTitle, labelOf } from "./permission-words";
import { PresetCards } from "./preset-cards";
import { PresetInputs } from "./preset-inputs";
import { MOST_IN_ABOUT, MOST_IN_NAME } from "./presets/words";

/** Keeps what an agent may do now, for the next one. */
export function SaveAsPreset({ agentId }: { agentId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState<string>();
  const close = () => setIsOpen(false);
  async function save(form: FormData) {
    const wrong = await saveAsPreset(form);
    setProblem(wrong);
    if (wrong) return;
    setSaved(name);
    setName("");
    setAbout("");
    close();
  }
  return (
    <>
      <ListRow
        lead={<AppIconTile name="" icon="copy" size={24} />}
        title="Keep these settings"
        subtitle={
          <span role="status">
            {saved ? `Saved as ${saved}` : "For the next agent"}
          </span>
        }
        trail={
          <Button aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            Save as preset
          </Button>
        }
      />
      {isOpen && (
        <form action={save}>
          <input type="hidden" name="id" value={agentId} />
          <Over
            title="Save as preset"
            description="It gets all the settings that this agent has now."
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Cancel
                </Button>
                <SubmitButton size="lg" variant="primary" working="Saving…">
                  Save preset
                </SubmitButton>
              </>
            }
          >
            <TextField
              label="Name"
              name="name"
              value={name}
              onChange={({ target }) => setName(target.value)}
              maxLength={MOST_IN_NAME}
              required
              autoComplete="off"
              error={problem}
              placeholder="Such as: Researcher"
            />
            <TextField
              label="What it's for"
              optional
              name="about"
              value={about}
              onChange={({ target }) => setAbout(target.value)}
              maxLength={MOST_IN_ABOUT}
              autoComplete="off"
              placeholder="Such as: Reads papers and takes notes"
            />
          </Over>
        </form>
      )}
    </>
  );
}

/** Replaces all that an agent may do with a preset, and says before what that changes. */
export function StartOver({
  agentId,
  permissions,
  items,
  presets,
  apiBefore,
}: {
  agentId: string;
  permissions: Permissions;
  items: readonly PermissionItem[];
  presets: readonly ShownPreset[];
  apiBefore: ApiPreset;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const preset = presets.find(({ id }) => id === presetId) ?? presets[0];
  if (!preset) return null;
  const changes = items
    .map((item) => ({
      ...item,
      ...differencesIn(item, permissions, preset.permissions),
    }))
    .filter(({ columns, tools }) => columns.length > 0 || tools > 0);
  const apiChanged = apiBefore.snapshot !== preset.api.snapshot;
  const close = () => {
    setIsOpen(false);
    setProblem(undefined);
  };
  async function start(form: FormData) {
    // One that's gone isn't among the cards any more. The owner picks another.
    const result = await startOver(form);
    if (result === true) close();
    setProblem(typeof result === "string" ? result : undefined);
  }
  return (
    <>
      <ListRow
        lead={<AppIconTile name="" icon="refresh" size={24} />}
        title="Replace these settings"
        subtitle="With those of a preset"
        trail={
          <Button aria-haspopup="dialog" onClick={() => setIsOpen(true)}>
            Start over
          </Button>
        }
      />
      {isOpen && (
        <form action={start}>
          <input type="hidden" name="id" value={agentId} />
          <PresetInputs preset={preset} />
          <Over
            title="Start over from a preset"
            description="It replaces all the settings that this agent has now."
            onClose={close}
            buttons={
              <>
                <Button size="lg" onClick={close}>
                  Cancel
                </Button>
                <SubmitButton size="lg" variant="primary" working="Replacing…">
                  Start over
                </SubmitButton>
              </>
            }
          >
            <PresetCards
              label="Preset"
              presets={presets}
              chosen={preset.id}
              onChoose={(id) => {
                setPresetId(id);
                setProblem(undefined);
              }}
            />
            <div className={styles.changes}>
              {problem && <InlineAlert tone="danger">{problem}</InlineAlert>}
              {changes.length > 0 && (
                <p className={styles.title}>{changedTitle(changes)}</p>
              )}
              {changes.length === 0 && !apiChanged && (
                <p className={styles.title}>
                  Nothing changes: it has these settings already
                </p>
              )}
              <ul>
                {changes.map(({ id, service, icon, label, columns, tools }) => (
                  <li key={id}>
                    <ServiceTile service={service} icon={icon} size={20} />
                    <span>{label}</span>
                    <div>
                      {columns.map(({ label, before, after }) => (
                        <span key={label}>
                          {label} {labelOf(before)}
                          <Icon name="arrow-right" size={12} label="to" />
                          <b>{labelOf(after)}</b>
                        </span>
                      ))}
                      {tools > 0 && (
                        <span>
                          {tools === 1
                            ? "1 tool changes"
                            : `${tools} tools change`}
                        </span>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
              {apiChanged && (
                <p className={styles.title}>API settings change</p>
              )}
              <ApiPresetRows
                lines={preset.api.lines}
                before={apiBefore.lines}
              />
              {(changes.length > 0 || apiChanged) && (
                <p className="ls-help">
                  Requests it may no longer make are cancelled.
                </p>
              )}
            </div>
          </Over>
        </form>
      )}
    </>
  );
}
