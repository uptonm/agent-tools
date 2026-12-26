import type { ShownPreset } from "./api-preset";

/** Which preset a form started with, for what that gives of the services' APIs. */
export const PresetInputs = ({ preset }: { preset: ShownPreset | undefined }) =>
  preset && (
    <>
      <input type="hidden" name="presetId" value={preset.id} />
      <input type="hidden" name="presetApi" value={preset.api.snapshot} />
    </>
  );
