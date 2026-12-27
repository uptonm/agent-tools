import { requireOwner } from "../../../../auth/clerk";
import { listPresets } from "../../../../db/presets";
import { Page, Stack } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { listEntries } from "../../connectors/entries";
import { Connect } from "../connect";
import { itemsOf } from "../permissions";
import { PresetList } from "../presets/preset-list";

export const metadata = { title: "Connect an agent" };

export default async function ConnectAgent() {
  const userId = await requireOwner();
  const [presets, entries] = await Promise.all([
    listPresets(userId),
    listEntries(userId),
  ]);
  return (
    <>
      <PageHeader
        title="Connect"
        parents={[{ label: "Agents", href: "/agents" }]}
      />
      <Page>
        <Stack>
          <Connect />
          <PresetList presets={presets} items={itemsOf(entries)} />
        </Stack>
      </Page>
    </>
  );
}
