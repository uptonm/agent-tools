import { Button, InlineAlert } from "@agent-tools/design-kit";
import { listDevices } from "../../../db/devices";
import { pushKeys } from "../../../notify/keys";
import { shortDayOf } from "../../../server/time";
import styles from "./inbox.module.css";

/** Says which of the owner's devices would no longer tell them about a request. */
export async function NoNotifications({ userId }: { userId: string }) {
  if (!pushKeys()) return null;
  const devices = await listDevices(userId);
  return devices.map(
    ({ id, name, isOn, failsSince }) =>
      isOn &&
      failsSince && (
        <div key={id} className={styles.notice}>
          <InlineAlert
            tone="warning"
            title={`${/^iP/.test(name) ? `Your ${name}` : name} gets no notifications.`}
            actions={
              <Button size="lg" href="/notifications">
                Open Notifications
              </Button>
            }
          >
            None got there since {shortDayOf(failsSince)}. Turn them off and on
            again on that device.
          </InlineAlert>
        </div>
      ),
  );
}
