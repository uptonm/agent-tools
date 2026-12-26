/**
 * B's queue settings: how many work at once, a picture of which provider each
 * tier's next task goes to, and the picked tier's ranked pool. How much is used
 * is the Usage page's to show.
 */

import { Logo, Model } from "./marks";
import {
  Button,
  Icon,
  IconButton,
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

const PROVIDER_NAMES = Object.keys(USAGE);
const TIERS = GROUPS.flatMap(({ names }) => names);

// Where each box's middle is, in the diagram's own height of 300.
const TIER_AT = [42, 94, 146, 222, 274];
const PROVIDER_AT = [36, 112, 188, 264];

/**
 * New: the tiers on the left, the providers on the right, and a line from each
 * tier to where its next task goes. A press on a tier shows its pool.
 */
function Balance({
  pools,
  shown,
  onShow,
}: {
  pools: Record<string, Choice[]>;
  shown: string;
  onShow: (name: string) => void;
}) {
  const next = TIERS.map((name) => nextOf(pools[name] ?? []));
  const goes = next.map((one) => PROVIDER_NAMES.indexOf(one?.provider ?? ""));
  return (
    <div className="q-balance">
      <div className="tiers">
        {GROUPS.map(({ title, names }) => (
          <div key={title}>
            <h4>{title}</h4>
            {names.map((name) => {
              const list = pools[name] ?? [];
              const one = nextOf(list);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={shown === name}
                  className={lacks(list) ? "wrong" : undefined}
                  onClick={() => onShow(name)}
                >
                  <strong>{name}</strong>
                  <span>
                    {one ? (
                      <Model model={one.model} provider={one.provider} />
                    ) : (
                      "Empty"
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <svg viewBox="0 0 100 300" preserveAspectRatio="none" aria-hidden="true">
        {/* The picked tier's line is drawn last, on top. */}
        {TIERS.map((name, index) => ({ name, index }))
          .sort((a) => (a.name === shown ? 1 : -1))
          .map(({ name, index }) => {
            const to = goes[index] ?? -1;
            if (to < 0) return null;
            const from = TIER_AT[index] ?? 0;
            const at = PROVIDER_AT[to] ?? 0;
            return (
              <path
                key={name}
                className={name === shown ? `p${to} picked` : `p${to}`}
                d={`M0 ${from} C55 ${from} 45 ${at} 100 ${at}`}
              />
            );
          })}
      </svg>
      <ul className="providers" aria-label="Providers">
        {PROVIDER_NAMES.map((provider, index) => {
          const takes = goes.filter((one) => one === index).length;
          const isWaiting = isAhead({ provider, model: "" } as Choice);
          return (
            <li
              key={provider}
              className={`p${index}${takes === 0 ? " idle" : ""}`}
            >
              <div>
                <strong>
                  <Logo provider={provider} />
                  <b>{provider}</b>
                </strong>
                <span className="ls-num">{left(provider)}%</span>
              </div>
              <span className="meter">
                <i style={{ width: `${left(provider)}%` }} />
              </span>
              <small>
                {isWaiting
                  ? takes > 0
                    ? `Waits, but next in ${takes}`
                    : "Waits"
                  : takes > 0
                    ? `Next in ${takes} ${takes === 1 ? "tier" : "tiers"}`
                    : "Next in none"}
              </small>
            </li>
          );
        })}
      </ul>
    </div>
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
                  <Model model={choice.model} provider={choice.provider} />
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
  const isBuild = GROUPS[0]?.names.includes(shown);
  return (
    <div className="q-queue">
        <div className="atonce">
          <div>
            <h3>At once</h3>
            <div className="slots" aria-hidden="true">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => (
                <i
                  key={slot}
                  className={
                    slot > atOnce ? "" : slot > PLACES ? "free" : "busy"
                  }
                />
              ))}
            </div>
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
      <section className="q-spread">
        <h3>Where the next task goes</h3>
        <Balance pools={pools} shown={shown} onShow={setShown} />
        <p className="ls-help usage">
          Percent is room left. Waits means ahead of pace.{" "}
          <a href="/usage">See Usage</a>
        </p>
      </section>
      <section className="q-pool-list">
        <h3>
          {shown} {isBuild ? "builders" : "reviewers"}
        </h3>
        <p className="ls-help">
          {pool.length > 0 && pool.every(isAhead)
            ? "All of these wait, so the one with the most room is next."
            : "Next is the first in your order that doesn't wait."}
          {isBuild ? "" : " A reviewer is from another provider if it can be."}
        </p>
        <Ranked
          key={shown}
          name={shown}
          pool={pool}
          onChange={(to) => setPools({ ...pools, [shown]: to })}
        />
      </section>
    </div>
  );
}
