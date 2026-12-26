/**
 * B's queue settings: how many work at once, how much room each provider has,
 * and one ranked pool at a time, with who would get the next task.
 */

import {
  Button,
  Icon,
  IconButton,
  ProgressBar,
} from "@agent-tools/design-kit";
import { type PointerEvent, useEffect, useState } from "react";
import { PLACES } from "./data";
import { BUILDERS, type Choice, REVIEWERS, USAGE, type Window } from "./models";
import { Edit, lacks, short } from "./settings";

const GROUPS = [
  { title: "Builds", by: "difficulty", names: Object.keys(BUILDERS) },
  { title: "Reviews", by: "risk", names: Object.keys(REVIEWERS) },
];

const DEFAULTS: Record<string, Choice[]> = { ...BUILDERS, ...REVIEWERS };

/** Kept while the sketch is open, so closing the settings loses nothing. */
let saved = { atOnce: PLACES, pools: DEFAULTS };

/** The window that stops a provider first, for this model. */
const tightest = (provider: string, model = ""): Window | undefined =>
  (USAGE[provider]?.windows ?? [])
    // A model's own window counts only for that model.
    .filter(({ label }) => label !== "Fable" || model.includes("Fable"))
    .sort((a, b) => b.used - a.used)[0];

const left = (provider: string, model?: string) =>
  100 - (tightest(provider, model)?.used ?? 0);

/** Whether any window of this model's provider is being spent too fast. */
const isAhead = ({ provider, model }: Choice) =>
  (USAGE[provider]?.windows ?? []).some(
    (one) =>
      one.used > one.passed &&
      (one.label !== "Fable" || model.includes("Fable")),
  );

/** The first in your order that isn't ahead of pace, or else the roomiest. */
const nextOf = (pool: Choice[]) =>
  pool.find((one) => !isAhead(one)) ??
  [...pool].sort(
    (a, b) => left(b.provider, b.model) - left(a.provider, a.model),
  )[0];

function Headroom() {
  return (
    <ul className="q-room" aria-label="Usage">
      {Object.entries(USAGE).map(([provider, { credits, windows }]) => {
        const first = tightest(provider);
        const isFast = windows.some((one) => one.used > one.passed);
        return (
          <li key={provider} className={isFast ? "fast" : undefined}>
            <div className="head">
              <strong>{provider}</strong>
              {credits && <span>{credits}</span>}
            </div>
            <p className={isFast ? "big fast" : "big"}>
              <b className="ls-num">{left(provider)}%</b> left
              <span>{isFast ? "ahead of pace" : first?.label}</span>
            </p>
            <div className="meter" aria-hidden="true">
              <i style={{ width: `${left(provider)}%` }} />
            </div>
            {windows.map(({ label, used, passed, resets }) => (
              <div
                key={label}
                className={used > passed ? "window fast" : "window"}
                title={`${used}% used, ${passed}% of the window passed`}
              >
                <span>{label}</span>
                <span className="gauge">
                  <ProgressBar value={used} />
                  <i style={{ left: `${passed}%` }} />
                </span>
                <span className="ls-num">{used}%</span>
                <span className="resets">{resets}</span>
              </div>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

/** A ranked pool: dragged by its handle, or moved with the arrow keys. */
function Ranked({
  name,
  pool,
  onChange,
}: {
  name: string;
  pool: Choice[];
  onChange: (pool: Choice[]) => void;
}) {
  const [edited, setEdited] = useState<number>();
  const [dragged, setDragged] = useState<number>();
  const next = nextOf(pool);
  const wrong = lacks(pool);
  const move = (key: number, to: number) => {
    const from = pool.findIndex((one) => one.key === key);
    if (to < 0 || to >= pool.length || from === to) return;
    const after = [...pool];
    after.splice(to, 0, ...after.splice(from, 1));
    onChange(after);
  };
  // The entry goes where the pointer is, while it moves.
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragged === undefined) return;
    const rows = [
      ...(event.currentTarget.closest("ol")?.children ?? []),
    ] as HTMLElement[];
    const to = rows.findIndex((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return event.clientY >= top && event.clientY < bottom;
    });
    if (to >= 0) move(dragged, to);
  };
  return (
    <>
      <ol className="q-ranked">
        {pool.map((choice, index) => (
          <li
            key={choice.key}
            className={[
              choice.key === dragged && "dragged",
              choice.key === edited && "open",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            <div className="entry">
              <button
                type="button"
                className="grip"
                aria-label={`Move ${choice.model} in ${name}, with the arrow keys`}
                onPointerDown={(event) => {
                  event.currentTarget.setPointerCapture(event.pointerId);
                  setDragged(choice.key);
                }}
                onPointerMove={drag}
                onPointerUp={() => setDragged(undefined)}
                onKeyDown={(event) => {
                  const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
                  if (!step) return;
                  event.preventDefault();
                  move(choice.key, index + step);
                }}
              >
                <Icon name="menu" size={12} />
              </button>
              <span className="rank ls-num">{index + 1}</span>
              <button
                type="button"
                className="what"
                aria-expanded={edited === choice.key}
                onClick={() =>
                  setEdited(edited === choice.key ? undefined : choice.key)
                }
              >
                <span className="model">
                  {short(choice)}
                  {choice === next && <em>Next</em>}
                  {choice !== next && isAhead(choice) && (
                    <em className="waits">Waits</em>
                  )}
                </span>
                <span className="from">
                  {choice.provider} · {choice.effort}
                </span>
                <span className="has ls-num">
                  {left(choice.provider, choice.model)}% left
                </span>
                <Icon
                  name={
                    edited === choice.key ? "chevron-down" : "chevron-right"
                  }
                  size={12}
                />
              </button>
            </div>
            {edited === choice.key && (
              <div className="editor">
                <Edit
                  choice={choice}
                  onChange={(to) =>
                    onChange(
                      pool.map((one) => (one.key === to.key ? to : one)),
                    )
                  }
                />
                <Button
                  size="sm"
                  variant="ghost"
                  icon="trash"
                  onClick={() =>
                    onChange(pool.filter(({ key }) => key !== choice.key))
                  }
                >
                  Remove
                </Button>
              </div>
            )}
          </li>
        ))}
      </ol>
      {wrong && (
        <p className="q-wrong" role="alert">
          {wrong}
        </p>
      )}
      <div className="q-pool-acts">
        <Button
          size="sm"
          icon="plus"
          onClick={() => {
            const key = Date.now();
            onChange([
              ...pool,
              {
                key,
                provider: "Claude",
                model: "Claude Sonnet 5.6",
                effort: "medium",
              },
            ]);
            setEdited(key);
          }}
        >
          Add a model
        </Button>
        {pool !== DEFAULTS[name] && (
          <Button
            size="sm"
            variant="ghost"
            icon="refresh"
            onClick={() => onChange(DEFAULTS[name] ?? [])}
          >
            Back to the default
          </Button>
        )}
      </div>
    </>
  );
}

export function QueueSettings() {
  const [atOnce, setAtOnce] = useState(saved.atOnce);
  const [pools, setPools] = useState(saved.pools);
  const [shown, setShown] = useState("Standard");
  useEffect(() => {
    saved = { atOnce, pools };
  }, [atOnce, pools]);
  const pool = pools[shown] ?? [];
  const group = GROUPS.find(({ names }) => names.includes(shown));
  return (
    <div className="q-queue">
      <section className="q-capacity">
        <div className="atonce">
          <div>
            <h3>At once</h3>
            <p>{PLACES} working now</p>
          </div>
          <fieldset className="stepper" aria-label="How many work at once">
            <button
              type="button"
              aria-label="One fewer"
              disabled={atOnce <= 1}
              onClick={() => setAtOnce(atOnce - 1)}
            >
              −
            </button>
            <output className="ls-num">{atOnce}</output>
            <button
              type="button"
              aria-label="One more"
              disabled={atOnce >= 8}
              onClick={() => setAtOnce(atOnce + 1)}
            >
              +
            </button>
          </fieldset>
        </div>
        <Headroom />
        <p className="ls-help">
          Bars show what's used. The mark is where even spending would be.
        </p>
      </section>
      <section className="q-pools">
        <nav aria-label="Pools">
          {GROUPS.map(({ title, by, names }) => (
            <div key={title}>
              <h3>
                {title} <span>by {by}</span>
              </h3>
              <div className="picks">
                {names.map((name) => {
                  const list = pools[name] ?? [];
                  const next = nextOf(list);
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={shown === name}
                      className={lacks(list) ? "wrong" : undefined}
                      onClick={() => setShown(name)}
                    >
                      <strong>{name}</strong>
                      <span>{next ? short(next) : "Empty"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="list">
          <h3>
            {shown} {group?.title === "Builds" ? "builders" : "reviewers"}
          </h3>
          {nextOf(pool) && (
            <p className="upnext">
              <span>Next task goes to</span>
              <strong>{short(nextOf(pool) as Choice)}</strong>
              <span>
                {nextOf(pool)?.provider}, {nextOf(pool)?.effort} ·{" "}
                {left(nextOf(pool)?.provider ?? "", nextOf(pool)?.model)}% left
              </span>
            </p>
          )}
          <p className="ls-help">
            The first in your order that isn't ahead of pace. If all are, the one
            with the most room
            {group?.title === "Reviews"
              ? ", and another provider than the builder's if it can."
              : "."}
          </p>
          <Ranked
            key={shown}
            name={shown}
            pool={pool}
            onChange={(to) => setPools({ ...pools, [shown]: to })}
          />
        </div>
      </section>
    </div>
  );
}
