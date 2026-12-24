"use client";

import { AppIconTile, Button } from "@agent-tools/design-kit";
import { type ReactNode, useActionState, useState } from "react";
import type { Preset } from "../../../../db/presets";
import { ActionBar } from "../../../../design/action-bar";
import { TextField } from "../../../../design/field";
import { Page } from "../../../../design/page";
import { SubmitButton } from "../../../../design/submit-button";
import { ChooseLevels, LevelInputs, useLevels } from "../choose-levels";
import { Legend, type LevelItem } from "../level-rows";
import { PresetCards } from "../preset-cards";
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
  alwaysAsks,
}: {
  /** Without one, it's new. */
  preset?: Preset;
  /** For a new one: those whose levels it can start with. */
  others?: readonly Preset[];
  items: readonly LevelItem[];
  alwaysAsks: ReactNode;
}) {
  const [problem, save] = useActionState(savePreset, undefined);
  const [name, setName] = useState(preset?.name ?? "");
  const [about, setAbout] = useState(preset?.about ?? "");
  const [startId, setStartId] = useState(NONE.id);
  const start = preset ?? others.find(({ id }) => id === startId);
  const chosen = useLevels(items, start?.levels);
  const { changed, on, forgetChanges } = chosen;
  const unsaved = preset
    ? changed + Number(name !== preset.name) + Number(about !== preset.about)
    : 0;
  return (
    <form action={save} className={styles.form}>
      {preset && <input type="hidden" name="id" value={preset.id} />}
      <LevelInputs chosen={chosen} />
      <Page>
        <header className={styles.title}>
          <AppIconTile name="" icon="layers" size={48} />
          <div>
            <h1 className="ls-h1">{preset ? preset.name : "New preset"}</h1>
            <p>
              {preset
                ? "Agents you already allowed keep the levels they have."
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
            <Section title="Start with the levels of">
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
            <ChooseLevels
              chosen={chosen}
              had={preset ? "Was" : start && `${start.name} has`}
              newer={preset?.newer}
              whyNew="Newer than this preset, so it's off"
            />
            {alwaysAsks}
          </Section>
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
