"use client";

import { AppIconTile, Button } from "@agent-tools/design-kit";
import { useActionState, useState } from "react";
import { ActionBar } from "../../../../design/action-bar";
import { TextField } from "../../../../design/field";
import { Page } from "../../../../design/page";
import { SubmitButton } from "../../../../design/submit-button";
import type { ShownPreset } from "../api-preset";
import { ApiPresetRows } from "../api-preset-rows";
import {
  ChoosePermissions,
  PermissionInputs,
  usePermissions,
} from "../choose-permissions";
import { Legend, type PermissionItem } from "../permission-rows";
import { PresetCards } from "../preset-cards";
import { PresetInputs } from "../preset-inputs";
import { Section, Sections } from "../sections";
import { savePreset } from "./actions";
import styles from "./preset-form.module.css";
import { MOST_IN_ABOUT, MOST_IN_NAME } from "./words";

const NONE = { id: "none", name: "None", about: "Everything off" };

/** A preset to change, or a new one. Nothing is saved before the button at the end. */
export function PresetForm({
  preset,
  others = [],
  items,
}: {
  /** Without one, it's new. */
  preset?: ShownPreset;
  /** For a new one: those it can start from. */
  others?: readonly ShownPreset[];
  items: readonly PermissionItem[];
}) {
  const [problem, save] = useActionState(savePreset, undefined);
  const [name, setName] = useState(preset?.name ?? "");
  const [about, setAbout] = useState(preset?.about ?? "");
  const [startId, setStartId] = useState(NONE.id);
  const start = preset ?? others.find(({ id }) => id === startId);
  const chosen = usePermissions(items, start?.permissions);
  const { changed, on, forgetChanges } = chosen;
  const unsaved = preset
    ? changed + Number(name !== preset.name) + Number(about !== preset.about)
    : 0;
  return (
    <form action={save} className={styles.form}>
      {preset && <input type="hidden" name="id" value={preset.id} />}
      {!preset && <PresetInputs preset={start} />}
      <PermissionInputs chosen={chosen} />
      <Page>
        <header className={styles.title}>
          <AppIconTile name="" icon="layers" size={48} />
          <div>
            <h1 className="ls-h1">{preset ? preset.name : "New preset"}</h1>
            <p>
              {preset
                ? "Agents you already allowed keep the settings they have."
                : "For the next agents you let in."}
            </p>
          </div>
        </header>
        <Sections>
          <div className={styles.fields}>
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
          </div>
          {!preset && others.length > 0 && (
            <Section title="Start with the settings of">
              <PresetCards
                label="Start with"
                presets={[NONE, ...others]}
                chosen={startId}
                onChoose={(id) => {
                  setStartId(id);
                  forgetChanges();
                }}
              />
            </Section>
          )}
          <Section title="What it gives">
            <Legend />
            <ChoosePermissions
              chosen={chosen}
              had={preset ? "Before" : start?.name}
              newer={preset?.newer}
              whyNew="Newer than this preset, so it's off"
            />
          </Section>
          {start && <ApiPresetRows lines={start.api.lines} />}
        </Sections>
      </Page>
      {preset && unsaved > 0 && (
        <ActionBar
          note={
            problem ??
            `${unsaved} unsaved ${unsaved === 1 ? "change" : "changes"}`
          }
        >
          <Button
            size="lg"
            onClick={() => {
              setName(preset.name);
              setAbout(preset.about);
              forgetChanges();
            }}
          >
            Discard
          </Button>
          <SubmitButton size="lg" variant="primary" working="Saving…">
            Save changes
          </SubmitButton>
        </ActionBar>
      )}
      {!preset && (
        <ActionBar
          note={
            problem ??
            (on > 0
              ? `${on} of ${items.length} turned on`
              : start?.api.lines.length
                ? "API settings"
                : "Everything is off")
          }
        >
          <Button size="lg" href="/agents">
            Cancel
          </Button>
          <SubmitButton size="lg" variant="primary" working="Creating…">
            Create preset
          </SubmitButton>
        </ActionBar>
      )}
    </form>
  );
}
