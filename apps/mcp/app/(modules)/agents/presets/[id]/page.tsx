import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../../auth/clerk";
import { listPresets } from "../../../../../db/presets";
import { PageHeader } from "../../../../../design/page-header";
import { listEntries } from "../../../connectors/entries";
import { AlwaysAsks } from "../../always-asks";
import { itemsOf } from "../../levels";
import { DeletePreset } from "../delete-preset";
import { PresetForm } from "../preset-form";

export const metadata = { title: "Preset" };

export default async function PresetPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).id);
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  const preset = presets.find((each) => each.id === id);
  if (!preset) notFound();
  return (
    <>
      <PageHeader
        title="Preset"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      >
        <DeletePreset
          id={preset.id}
          name={preset.name}
          isLast={presets.length === 1}
        />
      </PageHeader>
      <PresetForm
        preset={preset}
        items={itemsOf(entries)}
        alwaysAsks={
          <AlwaysAsks connectors={entries.map(({ connector }) => connector)} />
        }
      />
    </>
  );
}
