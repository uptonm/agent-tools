"use client";

import { AppIconTile, Button, Icon, ListRow } from "@agent-tools/design-kit";
import { useState } from "react";
import type { Permissions } from "../../../access/permissions";
import type { Preset } from "../../../db/presets";
import { TextField } from "../../../design/field";
import { Over } from "../../../design/over";
import { SubmitButton } from "../../../design/submit-button";
import { ServiceTile } from "../../../services/service-tile";
import { saveAsPreset, startOver } from "./actions";
import styles from "./agent-presets.module.css";
import { differencesIn } from "./differences";
import type { PermissionItem } from "./permission-rows";
import { labelOf } from "./permission-words";
import { PresetCards } from "./preset-cards";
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

/** "2 connectors change". A part of Agent Tools itself is no connector, so with one among them it's rows. */
function changedTitle(changes: readonly Pick<PermissionItem, "group">[]) {
  const [one, more] = changes.some(({ group }) => group === "own")
    ? ["row changes", "rows change"]
    : ["connector changes", "connectors change"];
  return `${changes.length} ${changes.length === 1 ? one : more}`;
}

/** Replaces all that an agent may do with a preset, and says before what that changes. */
export function StartOver({
  agentId,
  permissions,
  items,
  presets,
}: {
  agentId: string;
  permissions: Permissions;
  items: readonly PermissionItem[];
  presets: readonly Preset[];
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [presetId, setPresetId] = useState<string>();
  const preset = presets.find(({ id }) => id === presetId) ?? presets[0];
  if (!preset) return null;
  const changes = items
    .map((item) => ({
      ...item,
      ...differencesIn(item, permissions, preset.permissions),
    }))
    .filter(({ columns, tools }) => columns.length > 0 || tools > 0);
  const close = () => setIsOpen(false);
  async function start(form: FormData) {
    // One that's gone isn't among the cards any more. The owner picks another.
    if (await startOver(form)) close();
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
          <input type="hidden" name="presetId" value={preset.id} />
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
              onChoose={setPresetId}
            />
            <div className={styles.changes}>
              <p className={styles.title}>
                {changes.length === 0
                  ? "Nothing changes: it has these settings already"
                  : changedTitle(changes)}
              </p>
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
              {changes.length > 0 && (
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
