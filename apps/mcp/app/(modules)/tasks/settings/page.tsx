import { Button } from "@agent-tools/design-kit";
import { requireOwner } from "../../../../auth/clerk";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { overview } from "../../../../queue/overview";
import { livePage } from "../../live-page";
import * as press from "./actions";
import { QueueSettings } from "./settings";
import styles from "./settings.module.css";

export const metadata = { title: "Queue settings" };

async function QueueSettingsPage() {
  const userId = await requireOwner();
  return (
    <>
      <PageHeader
        title="Queue settings"
        parents={[{ label: "Tasks", href: "/tasks" }]}
      >
        <Button href="/tasks" size="sm" variant="ghost">
          Done
        </Button>
      </PageHeader>
      <Page>
        <div className={styles.standalone}>
          <QueueSettings overview={await overview(userId)} press={press} />
        </div>
      </Page>
    </>
  );
}

export default livePage("tasks", QueueSettingsPage, "T3 Code");
