"use client";

import {
  Badge,
  Button,
  Icon,
  IconButton,
  InlineAlert,
  Spinner,
  Switch,
} from "@agent-tools/design-kit";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Name } from "../../untrusted";
import {
  forget,
  muteDevice,
  switchTo,
  testAfterClosing,
  turnOnHere,
} from "./actions";
import styles from "./page.module.css";
import { TestButton } from "./test-button";
import { type Here, lookHere, subscribe } from "./this-browser";

/** A device as the page shows it. */
export interface Row {
  readonly id: string;
  readonly name: string;
  readonly isOn: boolean;
  readonly soundMuted: boolean;
  /** How it's doing, in words. */
  readonly about: string;
  /** Whether nothing gets there any more. */
  readonly isFailing: boolean;
  readonly hasEnded: boolean;
}

/** Said when something broke on the way, here or on the server. */
const DIDNT_WORK = "That didn't work. Try again in a moment.";

/** Where notifications go: this device first, and then the others. */
export function Devices({
  publicKey,
  rows,
  repair,
}: {
  publicKey: string;
  rows: readonly Row[];
  repair?: string | undefined;
}) {
  const [here, setHere] = useState<Here>();
  const [message, setMessage] = useState<string>();
  const [isBusy, start] = useTransition();
  const [repairing, setRepairing] = useState(repair);
  const look = useCallback(() => {
    void lookHere().then(setHere);
  }, []);
  // The owner may allow it in the browser's settings, and come back.
  useEffect(() => {
    look();
    window.addEventListener("focus", look);
    return () => window.removeEventListener("focus", look);
  }, [look]);

  /** One change at a time. */
  const change = (work: () => Promise<string | undefined>) =>
    start(async () => {
      setMessage(undefined);
      try {
        setMessage(await work());
      } catch {
        setMessage(DIDNT_WORK);
      }
      look();
    });
  const own =
    here?.can === "yes" ? rows.find(({ id }) => id === here.id) : undefined;

  const turnOn = () => {
    // Before anything else: the browser only asks right after a press.
    const subscribed = subscribe(publicKey);
    change(async () => {
      const subscription = await subscribed;
      // The page then says how to allow it.
      if (!subscription) return undefined;
      return (await turnOnHere(subscription))
        ? undefined
        : "This browser gets its notifications from a service that Agent Tools doesn't send to. Use Safari, Chrome, Edge or Firefox.";
    });
  };
  const switchOther = (id: string, isOn: boolean) =>
    change(async () => {
      await switchTo(id, isOn);
      return undefined;
    });

  const forgetButton = (row: Row) => (
    <Button
      size="sm"
      disabled={isBusy}
      onClick={() =>
        change(async () =>
          (await forget(row.id))
            ? "Device forgotten. To enable notifications again, open Agent Tools on that device."
            : "The device changed. Check the list and try again.",
        )
      }
    >
      Forget
    </Button>
  );

  const sound = ({ id, name, soundMuted }: Row) => (
    <IconButton
      icon="bell"
      label={`Sound on ${name}`}
      pressed={!soundMuted}
      size="sm"
      disabled={isBusy}
      onClick={() =>
        change(async () => {
          await muteDevice(id, !soundMuted);
          return undefined;
        })
      }
    />
  );

  const others = rows.filter((row) => row !== own);
  const isOnHomeScreen = here?.can !== "from the Home Screen";
  if (!isOnHomeScreen && others.length === 0) {
    return <AddToHomeScreen name={here.name} />;
  }
  return (
    <>
      {!isOnHomeScreen && <AddToHomeScreen name={here.name} />}
      <section>
        <h2>Devices</h2>
        {!here && (
          <div className={styles.device}>
            <Spinner size={16} label="Looking at this browser" />
          </div>
        )}
        {here && isOnHomeScreen && (
          <OwnRow
            {...{ here, own, isBusy }}
            controls={
              own &&
              (own.isOn ? !own.isFailing && sound(own) : forgetButton(own))
            }
            onRepair={turnOn}
            onSwitch={(isOn) =>
              isOn || !own ? turnOn() : switchOther(own.id, false)
            }
          />
        )}
        {others.map((row) => {
          const { id, name, isOn, about, isFailing } = row;
          const showRepair = isFailing && repairing === id;
          return (
            <div key={id}>
              <Line name={name} title={name} about={about} failing={isFailing}>
                {isFailing && (
                  <Button
                    size="sm"
                    aria-expanded={showRepair}
                    onClick={() => setRepairing(showRepair ? undefined : id)}
                  >
                    Repair
                  </Button>
                )}
                {isOn && !isFailing && sound(row)}
                {!isOn && forgetButton(row)}
                <Switch
                  aria-label={name}
                  checked={isOn}
                  disabled={isBusy}
                  onChange={(isOn) => switchOther(id, isOn)}
                />
              </Line>
              {showRepair && (
                <p className={styles.repairHelp}>
                  Open Devices &amp; sound on <Name text={name} />. Choose
                  Repair there, or turn notifications on for this device if it
                  needs registering. Then send a test.
                </p>
              )}
            </div>
          );
        })}
        <div className={styles.test}>
          <TestButton disabled={!rows.some(({ isOn }) => isOn)} />
          {own?.isOn && !own.hasEnded && (
            <Button
              size="sm"
              disabled={isBusy}
              onClick={() =>
                change(async () => {
                  await testAfterClosing(own.id);
                  return "Close Agent Tools now. In 10 seconds we’ll send a test to this device only. Tap it to open Notifications.";
                })
              }
            >
              Test this device in 10 seconds
            </Button>
          )}
          {message && (
            <p role="status" className="ls-help">
              {message}
            </p>
          )}
        </div>
      </section>
    </>
  );
}

/** The device that shows the page. */
function OwnRow({
  here,
  own,
  isBusy,
  onSwitch,
  onRepair,
  controls,
}: {
  here: Here;
  own: Row | undefined;
  isBusy: boolean;
  onSwitch: (isOn: boolean) => void;
  onRepair: () => void;
  controls: React.ReactNode;
}) {
  const { name, can } = here;
  const title = /^iP/.test(name) ? `This ${name}` : `This browser, ${name}`;
  if (can === "never") {
    return (
      <Line
        name={name}
        title={title}
        about={
          /^iP/.test(name)
            ? "Notifications need iOS or iPadOS 16.4 or later and the Home Screen app."
            : "Notifications unavailable. Try a regular window in Safari, Chrome, Edge or Firefox."
        }
      />
    );
  }
  if (can === "not allowed") {
    return (
      <>
        <Line name={name} title={title} about="Off" />
        <InlineAlert
          tone="warning"
          title={
            /^iP/.test(name)
              ? "Notifications are turned off in Settings."
              : "This browser doesn't allow notifications from Agent Tools."
          }
        >
          {/^iP/.test(name)
            ? "Open Settings, then Notifications, then Agent Tools, and allow them. Then come back here."
            : "Allow them in its settings for this site. Then come back here."}
        </InlineAlert>
      </>
    );
  }
  return (
    <Line
      name={name}
      title={title}
      about={own?.about ?? "Off"}
      failing={own?.isFailing}
      current
    >
      {own?.isFailing && (
        <Button size="sm" loading={isBusy} onClick={onRepair}>
          Repair
        </Button>
      )}
      {controls}
      <Switch
        aria-label={`Enable notifications on ${title}`}
        checked={own?.isOn ?? false}
        disabled={isBusy}
        onChange={onSwitch}
      />
    </Line>
  );
}

function Line({
  name,
  title,
  about,
  failing,
  current,
  children,
}: {
  name: string;
  title: string;
  about: string;
  failing?: boolean | undefined;
  current?: boolean;
  children?: React.ReactNode;
}) {
  const isPhone = /^iP|Android/.test(name);
  return (
    <div className={styles.device}>
      <Icon name={isPhone ? "phone" : "laptop"} size={16} color="text-muted" />
      <div className={styles.words}>
        <div className={styles.name}>
          <Name text={title} />
          {current && <Badge tone="info">This device</Badge>}
        </div>
        <span className={failing ? styles.failing : "ls-help"}>{about}</span>
      </div>
      {children}
    </div>
  );
}

const STEPS = [
  { icon: "upload", title: "Tap Share", detail: "In Safari, on this page." },
  {
    icon: "plus",
    title: "Choose Add to Home Screen",
    detail: "Leave Open as Web App on.",
  },
  {
    icon: "bell",
    title: "Open Agent Tools from there",
    detail:
      "Sign in if it asks. Open Notifications in the menu, choose Devices & sound and turn them on.",
  },
];

/** What to do first on an iPhone or iPad. */
function AddToHomeScreen({ name }: { name: string }) {
  return (
    <section>
      <h2>Get them on this {name}</h2>
      <p className="ls-help">
        An {name} only allows this for a site on its Home Screen. You do it
        once, and it takes about a minute.
      </p>
      <ol className={styles.steps}>
        {STEPS.map(({ icon, title, detail }, at) => (
          <li key={title} className={styles.device}>
            <span className={styles.number}>{at + 1}</span>
            <div className={styles.words}>
              <span className={styles.name}>{title}</span>
              <span className="ls-help">{detail}</span>
            </div>
            <Icon name={icon} size={20} color="text-muted" />
          </li>
        ))}
      </ol>
    </section>
  );
}
