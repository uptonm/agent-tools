"use client";

import { Button, Dialog, Icon, Switch } from "@agent-tools/design-kit";
import { useEffect, useState, useTransition } from "react";
import type { NotificationReason } from "../../../db/schema/notifications";
import { useIsPhone } from "../../../design/use-is-phone";
import { appBadgeAvailability } from "../../../frame/app-badge";
import { reasonOptions, reasons } from "../../../notify/log-entries";
import { Name } from "../../untrusted";
import { muteReason } from "./actions";
import { Devices, type Row } from "./devices";
import { Reason } from "./log";
import styles from "./log.module.css";
import { TestButton } from "./test-button";

interface Settings {
  rows: Row[];
  publicKey: string;
  quietHours: number;
  mutedReasons: NotificationReason[];
}

const badgeHelp = {
  install:
    "Install Agent Tools and open it from its app icon to use the badge.",
  permission:
    "Allow notifications and enable Badges in your device settings to show the app icon badge.",
  unsupported:
    "This browser or operating system doesn’t display a numbered app icon badge.",
  available:
    "When badges are enabled on this device, the app icon shows how many approvals and decisions are waiting for you.",
};

function BadgeSettings() {
  const [availability, setAvailability] = useState<keyof typeof badgeHelp>();
  useEffect(() => {
    const check = () => setAvailability(appBadgeAvailability());
    check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);
  return (
    <section>
      <h2>App icon badge</h2>
      {availability && <p>{badgeHelp[availability]}</p>}
      <p>
        If you answer on another device while this app is closed, reopen it to
        check the current count. The next Agent Tools notification also carries
        a fresh count from when it was sent.
      </p>
    </section>
  );
}

export function SettingsContent({
  rows,
  publicKey,
  quietHours,
  mutedReasons,
  repair,
}: Settings & { repair?: string | undefined }) {
  const [error, setError] = useState(false);
  const [busy, start] = useTransition();
  return (
    <div className={styles.settings}>
      <Devices rows={rows} publicKey={publicKey} repair={repair} />
      <BadgeSettings />
      <section>
        <h2>Sound by reason</h2>
        <ul className={styles.soundSettings}>
          {reasonOptions.map((reason) => (
            <li key={reason}>
              <Reason reason={reason} />
              <Switch
                aria-label={`Sound for ${reasons[reason].label.toLowerCase()} notifications`}
                checked={!mutedReasons.includes(reason)}
                disabled={busy}
                onChange={(on) =>
                  start(async () => {
                    setError(false);
                    try {
                      await muteReason(reason, !on);
                    } catch {
                      setError(true);
                    }
                  })
                }
              />
            </li>
          ))}
        </ul>
        {error && (
          <p role="status">The sound setting couldn't be saved. Try again.</p>
        )}
        <p>
          Each device has its own sound timer. After the first sound, later
          notifications stay silent until you open Approvals or {quietHours}{" "}
          hours pass. Agent messages have a separate timer from approvals. Tests
          skip the timer and use your sound settings.
        </p>
        <p>Finished work and acknowledgments stay in Agent Tools.</p>
      </section>
    </div>
  );
}

export function SettingsButton({
  settings,
  repair,
  variant = "raised",
  children,
}: {
  settings: Settings;
  repair?: string | undefined;
  variant?: "raised" | "ghost";
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const isPhone = useIsPhone();
  const url = repair
    ? `/notifications/settings?repair=${repair}`
    : "/notifications/settings";
  const close = () => setOpen(false);
  return (
    <>
      <Button
        size="sm"
        variant={variant}
        icon={variant === "ghost" ? "settings" : undefined}
        href={isPhone ? url : undefined}
        aria-haspopup={isPhone ? undefined : "dialog"}
        onClick={isPhone ? undefined : () => setOpen(true)}
      >
        {children}
      </Button>
      {open && !isPhone && (
        <Dialog
          open
          title="Devices & sound"
          onClose={close}
          footer={<Button onClick={close}>Done</Button>}
        >
          <SettingsContent {...settings} repair={repair} />
        </Dialog>
      )}
    </>
  );
}

export function Health(settings: Settings) {
  const enabled = settings.rows.filter(({ isOn }) => isOn);
  const broken = enabled.filter(({ isFailing }) => isFailing);
  const ready = enabled.length - broken.length;
  const one = broken.length === 1 ? broken[0] : undefined;

  return (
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
              {one ? (
                <>
                  <Name text={one.name} /> ·{" "}
                  {one.hasEnded ? "subscription expired" : "delivery failing"}
                </>
              ) : (
                `${broken.length} devices need attention`
              )}
            </span>
            <SettingsButton settings={settings} repair={one?.id}>
              Repair
            </SettingsButton>
          </span>
        )}
      </div>
      <div className={styles.controls}>
        <SettingsButton settings={settings} variant="ghost">
          Devices &amp; sound
        </SettingsButton>
        {enabled.length > 0 && <TestButton inline />}
      </div>
    </div>
  );
}
