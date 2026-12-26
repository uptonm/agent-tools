import type { Preset } from "../../../db/presets";
import { apiPresetSnapshot } from "./api-preset";

/** Which preset a form started with, for what that gives of the services' APIs: the form's own settings don't name those. */
export const PresetInputs = ({ preset }: { preset: Preset | undefined }) =>
  preset && (
    <>
      <input type="hidden" name="presetId" value={preset.id} />
      <input
        type="hidden"
        name="presetApi"
        value={apiPresetSnapshot(preset.permissions)}
      />
    </>
  );
