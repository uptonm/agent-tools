import { notFound } from "next/navigation";
import { requireOwner } from "../../../auth/clerk";
import { type Device, listDevices, QUIET_HOURS } from "../../../db/devices";
import { Page, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { TitledCard } from "../../../design/titled-card";
import { pushKeys } from "../../../notify/keys";
import { agoAfter, shortDayOf } from "../../../server/time";
import { Devices } from "./devices";
import styles from "./page.module.css";

export const metadata = { title: "Notifications" };

function aboutOf({ isOn, failsSince, lastAt }: Device): string {
  if (!isOn) return "Off";
  if (failsSince) return `None got there since ${shortDayOf(failsSince)}.`;
  return lastAt ? `Last one ${agoAfter(lastAt)}` : "On";
}

/** Which of the owner's devices hear about what waits for them. */
export default async function Notifications() {
  const userId = await requireOwner();
  const keys = pushKeys();
  // Then nothing leads here either.
  if (!keys) notFound();
  const devices = await listDevices(userId);
  return (
    <>
      <PageHeader title="Notifications" />
      <Page>
        <Stack>
          <Devices
            publicKey={keys.publicKey}
            rows={devices.map((device) => ({
              id: device.id,
              name: device.name,
              isOn: device.isOn,
              about: aboutOf(device),
              isFailing: device.isOn && device.failsSince !== undefined,
            }))}
          />
          <TitledCard title="When you get one">
            <div className={styles.when}>
              <p>
                When an agent needs your approval. A tap opens the request. You
                approve it there, not on the lock screen.
              </p>
              <p>
                The first one makes a sound. Until you open Approvals, more of
                them come without one. After {QUIET_HOURS} hours, the next one
                makes a sound again.
              </p>
              <p>
                It says which agent asks and for what kind of change. What
                exactly it would change is only on the page.
              </p>
            </div>
          </TitledCard>
        </Stack>
      </Page>
    </>
  );
}
