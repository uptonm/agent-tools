"use client";

import { Button, Dialog, Icon, InlineAlert } from "@agent-tools/design-kit";
import { useState } from "react";
import { useIsPhone } from "../../../design/use-is-phone";
import { Name } from "../../untrusted";
import { Devices, type Row } from "./devices";
import styles from "./log.module.css";
import { TestButton } from "./test-button";

export function SettingsContent({
  rows,
  publicKey,
  quietHours,
  repair,
}: {
  rows: Row[];
  publicKey: string;
  quietHours: number;
  repair?: string | undefined;
}) {
  const device = rows.find((row) => row.id === repair && row.isFailing);
  return (
    <div className={styles.settings}>
      {device && (
        <InlineAlert tone="warning" title={`Register ${device.name} again`}>
          Open Devices &amp; sound on this device. Turn notifications off and
          on, or press Register again if shown. Then send a test.
        </InlineAlert>
      )}
      <Devices rows={rows} publicKey={publicKey} />
      <section>
        <h2>When you get one</h2>
        <p>
          Questions, approvals, tests and access requests can reach the lock
          screen. The first notification makes a sound. Later ones are silent
          until you open Approvals or {quietHours} hours pass. Agent messages
          have a separate timer from approvals.
        </p>
      </section>
    </div>
  );
}

export function Health({
  rows,
  publicKey,
  quietHours,
}: {
  rows: Row[];
  publicKey: string;
  quietHours: number;
}) {
  const [settings, setSettings] = useState<{ repair?: string }>();
  const isPhone = useIsPhone();
  const enabled = rows.filter(({ isOn }) => isOn);
  const broken = enabled.filter(({ isFailing }) => isFailing);
  const ready = enabled.length - broken.length;
  const close = () => setSettings(undefined);

  return (
    <>
      <div className={styles.health}>
        <div className={styles.deviceStatus}>
          <span className={styles.ready}>
            {ready > 0 && <Icon name="check" size={14} />}
            {enabled.length
              ? `${ready} ${ready === 1 ? "device" : "devices"} ready`
              : "No devices enabled"}
          </span>
          {broken.length > 0 && (
            <span className={styles.warning}>
              <Icon name="alert-triangle" size={14} />
              <span>
                {broken.length === 1 && broken[0] ? (
                  <>
                    <Name text={broken[0].name} /> ·{" "}
                    {broken[0].hasEnded
                      ? "subscription expired"
                      : "delivery failing"}
                  </>
                ) : (
                  `${broken.length} devices need attention`
                )}
              </span>
              <Button
                size="sm"
                variant="raised"
                href={
                  isPhone
                    ? `/notifications/settings?repair=${broken[0]?.id ?? ""}`
                    : undefined
                }
                onClick={
                  isPhone
                    ? undefined
                    : () =>
                        setSettings(broken[0] ? { repair: broken[0].id } : {})
                }
              >
                Repair
              </Button>
            </span>
          )}
        </div>
        <div className={styles.controls}>
          <Button
            size="sm"
            variant="ghost"
            icon="settings"
            href={isPhone ? "/notifications/settings" : undefined}
            aria-haspopup={isPhone ? undefined : "dialog"}
            onClick={isPhone ? undefined : () => setSettings({})}
          >
            Devices &amp; sound
          </Button>
          {enabled.length > 0 && <TestButton inline />}
        </div>
      </div>
      {settings && !isPhone && (
        <Dialog open title="Devices & sound" onClose={close} size="lg">
          <SettingsContent
            rows={rows}
            publicKey={publicKey}
            quietHours={quietHours}
            repair={settings.repair}
          />
        </Dialog>
      )}
    </>
  );
}
