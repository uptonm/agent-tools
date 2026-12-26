"use client";

import { InlineAlert } from "@agent-tools/design-kit";
import { type ReactNode, useState } from "react";
import { ActionBar } from "../../../design/action-bar";
import { OneOf } from "../../../design/one-of";
import { Page } from "../../../design/page";
import { SubmitButton } from "../../../design/submit-button";
import { allow, disconnect } from "./actions";
import { allowRequest, denyRequest } from "./add/actions";
import type { ShownPreset } from "./api-preset";
import { ApiPresetRows } from "./api-preset-rows";
import {
  ChoosePermissions,
  PermissionInputs,
  usePermissions,
} from "./choose-permissions";
import { Legend, type PermissionItem } from "./permission-rows";
import { PresetCards } from "./preset-cards";
import { PresetInputs } from "./preset-inputs";
import { bringBack } from "./presets/actions";
import { Section, Sections } from "./sections";

/**
 * The page of an agent that isn't in: a preset, any change to it, and then the
 * buttons. Either for an agent that's here, or for one that asks from a machine
 * and that nothing is saved about yet.
 */
export function LetIn({
  agentId,
  requestId,
  replaces,
  wasIn,
  items,
  presets,
  about,
}: {
  agentId?: string;
  /** Of an agent that ran `agent-tools agent add`. */
  requestId?: string;
  /** The agent that's there under its name already, which the owner sees above. Allow replaces that one, or nothing. */
  replaces?: string | undefined;
  /** Whether the owner disconnected it before. */
  wasIn: boolean;
  items: readonly PermissionItem[];
  presets: readonly ShownPreset[];
  /** Who it is. */
  about: ReactNode;
}) {
  const [presetId, setPresetId] = useState<string>();
  const preset = presets.find(({ id }) => id === presetId) ?? presets[0];
  const chosen = usePermissions(items, preset?.permissions);
  const { changed, on, forgetChanges } = chosen;
  const which = requestId ? (
    <>
      <input type="hidden" name="request" value={requestId} />
      <input type="hidden" name="replaces" value={replaces ?? ""} />
    </>
  ) : (
    <input type="hidden" name="id" value={agentId} />
  );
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
          {preset && <ApiPresetRows lines={preset.api.lines} />}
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
            <form action={requestId ? denyRequest : disconnect}>
              {which}
              <SubmitButton size="lg" working="Keeping it out…">
                Don't allow
              </SubmitButton>
            </form>
          )}
          <form action={requestId ? allowRequest : allow}>
            {which}
            <PresetInputs preset={preset} />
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
