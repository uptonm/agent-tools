import { requireOwner } from "../../../../../auth/clerk";
import { listEntries } from "../../../../../connectors/entries";
import { listPresets } from "../../../../../db/presets";
import { PageHeader } from "../../../../../design/page-header";
import { showPresets } from "../../api-preset";
import { itemsOf } from "../../permissions";
import { PresetForm } from "../preset-form";

export const metadata = { title: "New preset" };

export default async function NewPreset() {
  const userId = await requireOwner();
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  return (
    <>
      <PageHeader
        title="New preset"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      <PresetForm
        others={
          await showPresets(
            entries.map(({ connector }) => connector),
            presets,
          )
        }
        items={itemsOf(entries)}
      />
    </>
  );
}
