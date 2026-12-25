"use client";

import { InlineAlert } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import type { Preset } from "../../../db/presets";
import { ActionBar } from "../../../design/action-bar";
import { OneOf } from "../../../design/one-of";
import { Page } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { allow, disconnect } from "./actions";
import {
  ChoosePermissions,
  PermissionInputs,
  usePermissions,
} from "./choose-permissions";
import { Legend, type PermissionItem } from "./permission-rows";
import { apiPresetSnapshot } from "./permissions";
import { PresetCards } from "./preset-cards";
import { bringBack } from "./presets/actions";
import { Section, Sections } from "./sections";

/** The page of an agent that isn't in: a preset, any change to it, and then the buttons. */
export function LetIn({
  agentId,
  wasIn,
  items,
  presets,
  about,
}: {
  agentId: string;
  /** Whether the owner disconnected it before. */
  wasIn: boolean;
  items: readonly PermissionItem[];
  presets: readonly Preset[];
  /** Who it is. */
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
        <Sections>
          {preset ? (
            <Section
              title="Start with a preset"
              description="It fills in the settings below. Change any of them before you allow it, or later."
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
            <Section title="Start with a preset">
              <InlineAlert
                tone="neutral"
                title="You have no presets"
                actions={
                  <form action={bringBack}>
                    <SubmitButton size="sm">Bring back the four</SubmitButton>
                  </form>
                }
              >
                So everything starts off. Turn on what it needs below, or bring
                back the four that came with Agent Tools.
              </InlineAlert>
            </Section>
          )}
          <Section title="What it may do">
            <Legend />
            <ChoosePermissions
              chosen={chosen}
              had={preset?.name}
              newer={preset?.newer}
              whyNew={`Newer than ${preset?.name}, so it's off`}
            />
          </Section>
        </Sections>
      </Page>
      <ActionBar
        note={
          preset ? (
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
        <OneOf>
          {!wasIn && (
            <form action={disconnect}>
              <input type="hidden" name="id" value={agentId} />
              <SubmitButton size="lg" working="Keeping it out…">
                Don't allow
              </SubmitButton>
            </form>
          )}
          <form action={allow}>
            <input type="hidden" name="id" value={agentId} />
            {preset && (
              <>
                <input type="hidden" name="presetId" value={preset.id} />
                <input
                  type="hidden"
                  name="presetApi"
                  value={apiPresetSnapshot(preset.permissions)}
                />
              </>
            )}
            <PermissionInputs chosen={chosen} />
            <SubmitButton
              size="lg"
              variant="primary"
              working={wasIn ? "Letting it in…" : "Allowing…"}
            >
              {wasIn ? "Let it back in" : "Allow"}
            </SubmitButton>
          </form>
        </OneOf>
      </ActionBar>
    </>
  );
}
