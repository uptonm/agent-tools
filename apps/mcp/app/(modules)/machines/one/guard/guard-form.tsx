"use client";

import { Button, InlineAlert } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { ActionBar } from "../../../../../design/action-bar";
import { Page } from "../../../../../design/page";
import { SubmitButton } from "../../../../../design/submit-button";
import type { ShownPreset } from "../../../agents/api-preset";
import { ApiPresetRows } from "../../../agents/api-preset-rows";
import {
  ChoosePermissions,
  PermissionInputs,
  usePermissions,
} from "../../../agents/choose-permissions";
import { Legend, type PermissionItem } from "../../../agents/permission-rows";
import { PresetCards } from "../../../agents/preset-cards";
import { PresetInputs } from "../../../agents/preset-inputs";
import { Section, Sections } from "../../../agents/sections";
import { guard } from "./actions";

/**
 * What changes when a machine is guarded, then what "Unnamed" may do there,
 * then the button. With an Unnamed on the machine already there's nothing to
 * pick: the sign-ins join it.
 */
export function GuardForm({
  name,
  machineIds,
  joins,
  back,
  items,
  presets,
  about,
}: {
  name: string;
  /** The owner's sign-ins that the page lists. The button ends these, and no others. */
  machineIds: readonly string[];
  /** The Unnamed that's on this machine already, which the page shows. */
  joins: string | undefined;
  /** The machine's page. */
  back: string;
  items: readonly PermissionItem[];
  presets: readonly ShownPreset[];
  about: ReactNode;
}) {
  const [presetId, setPresetId] = useState<string>();
  const preset = presets.find(({ id }) => id === presetId) ?? presets[0];
  const chosen = usePermissions(items, preset?.permissions);
  const { changed, on, forgetChanges } = chosen;
  return (
    <>
      <Page>
        {about}
        {!joins && (
          <Sections>
            {preset ? (
              <Section
                title="What Unnamed may do there"
                description="Start with a preset. It fills in the settings below. Change any of them now, or later on its page."
              >
                <PresetCards
                  label="Preset"
                  presets={presets}
                  chosen={preset.id}
                  onChoose={(id) => {
                    setPresetId(id);
                    forgetChanges();
                  }}
                />
              </Section>
            ) : (
              <Section title="What Unnamed may do there">
                <InlineAlert tone="neutral" title="You have no presets">
                  So everything starts off. Turn on what it needs below.
                </InlineAlert>
              </Section>
            )}
            <Section title="Each tool">
              <Legend />
              <ChoosePermissions
                chosen={chosen}
                had={preset?.name}
                newer={preset?.newer}
                whyNew={`Newer than ${preset?.name}, so it's off`}
              />
            </Section>
            {preset && <ApiPresetRows lines={preset.api.lines} />}
          </Sections>
        )}
      </Page>
      <ActionBar
        note={
          joins ? (
            "It joins Unnamed there"
          ) : preset ? (
            <>
              <b>{preset.name}</b>
              {changed > 0 && `, ${changed} changed`}
            </>
          ) : on > 0 ? (
            `${on} of ${items.length} turned on`
          ) : (
            "Everything is off"
          )
        }
      >
        <Button href={back} size="lg">
          Change nothing
        </Button>
        <form action={guard}>
          <input type="hidden" name="name" value={name} />
          {machineIds.map((id) => (
            <input key={id} type="hidden" name="machine" value={id} />
          ))}
          <input type="hidden" name="joins" value={joins ?? ""} />
          {!joins && (
            <>
              <PresetInputs preset={preset} />
              <PermissionInputs chosen={chosen} />
            </>
          )}
          <SubmitButton size="lg" variant="primary" working="Saving…">
            Count as Unnamed
          </SubmitButton>
        </form>
      </ActionBar>
    </>
  );
}
