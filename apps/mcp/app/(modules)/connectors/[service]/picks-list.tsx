"use client";

import {
  Badge,
  Button,
  InlineAlert,
  SearchField,
  Switch,
  TextLink,
} from "@agent-tools/design-kit";
import { useMemo, useOptimistic, useState, useTransition } from "react";
import styles from "./picks-list.module.css";

// What Agent Tools may get to at a service, one switch each. Every switch saves
// itself, and says what it would stop.

/** One thing that can be on or off, such as a repo. */
export interface PickRow {
  readonly id: string;
  readonly name: string;
  readonly isOn: boolean;
  /** What the owner should know about it, in a word: "Archived". */
  readonly marks: readonly string[];
  /** What uses it, such as "The queue works on it.", and what that means while it's off. */
  readonly whileOn?: string | undefined;
  readonly whileOff?: string | undefined;
}

/** What went wrong, if something did. Then nothing has changed. */
export type Flip = (id: string, isOn: boolean) => Promise<{ problem?: string }>;

interface Props {
  /** The service, such as "GitHub". */
  readonly label: string;
  /** What one of them is called: "repo". */
  readonly noun: string;
  /** In the service's order. Those that are on don't have to be first. */
  readonly rows: readonly PickRow[];
  /** The service's own page, where the app gets more of them. */
  readonly managePage: string;
  readonly flip: Flip;
}

/** How many that are off show before "Show all". */
const OFF_AT_FIRST = 8;

/** What's on is on top. */
const orderOf = (rows: readonly PickRow[]) =>
  rows
    .toSorted((one, other) => Number(other.isOn) - Number(one.isOn))
    .map(({ id }) => id);

export function PicksList({ label, noun, rows, managePage, flip }: Props) {
  const [words, setWords] = useState("");
  const [isAll, setIsAll] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [, save] = useTransition();
  const [flipped, noteFlipped] = useOptimistic(
    new Map<string, boolean>(),
    (all, [id, isOn]: [string, boolean]) => new Map(all).set(id, isOn),
  );
  // Nothing moves away under a finger. So a row that was pressed stays in its
  // place until the owner searches or opens the page again.
  const [order, setOrder] = useState(() => orderOf(rows));
  const shown = useMemo(() => {
    const places = new Map(order.map((id, place) => [id, place]));
    const placeOf = ({ id }: PickRow) => places.get(id) ?? order.length;
    return rows.toSorted((one, other) => placeOf(one) - placeOf(other));
  }, [rows, order]);

  const isOn = (row: PickRow) => flipped.get(row.id) ?? row.isOn;
  const wanted = words.trim().toLowerCase();
  const found = shown.filter(({ name }) => name.toLowerCase().includes(wanted));
  const first = order.filter((id) =>
    rows.some((row) => row.id === id && row.isOn),
  ).length;
  const visible =
    wanted || isAll ? found : found.slice(0, first + OFF_AT_FIRST);
  const many = `${rows.length} ${noun}s`;

  const press = (row: PickRow, next: boolean) =>
    save(async () => {
      noteFlipped([row.id, next]);
      const answer = await flip(row.id, next);
      setProblem(answer.problem);
    });

  return (
    <div className={styles.picks}>
      <p className="ls-help">
        {`Agent Tools only gets to the ones that are on. A new ${noun} starts off.`}
      </p>
      {!rows.some(isOn) && (
        <InlineAlert tone="warning" title={`No ${noun} is on`}>
          {`Until you turn one on, Agent Tools can't read or change anything on ${label}.`}
        </InlineAlert>
      )}
      {problem && (
        <InlineAlert tone="danger" title="That didn't work">
          {problem}
        </InlineAlert>
      )}
      <SearchField
        aria-label={`Search ${many}`}
        placeholder={`Search ${many}`}
        value={words}
        onChange={(value) => {
          setWords(value);
          setOrder(orderOf(rows));
        }}
      />
      <ul className={styles.rows}>
        {visible.map((row) => (
          <li key={row.id}>
            <Switch
              end
              checked={isOn(row)}
              onChange={(next) => press(row, next)}
              help={isOn(row) ? row.whileOn : row.whileOff}
              label={
                <span className={styles.name}>
                  {row.name}
                  {row.marks.map((mark) => (
                    <Badge key={mark}>{mark}</Badge>
                  ))}
                </span>
              }
            />
          </li>
        ))}
      </ul>
      <p className="ls-sr" role="status">
        {wanted && `${found.length} found`}
      </p>
      {found.length === 0 && (
        <p className="ls-help">
          {wanted
            ? `No ${noun} here has that in its name.`
            : `${label} shows no ${noun} to Agent Tools yet.`}
        </p>
      )}
      <div className={styles.foot}>
        {visible.length < found.length ? (
          <Button size="sm" onClick={() => setIsAll(true)}>
            {`Show all ${rows.length}`}
          </Button>
        ) : (
          <span />
        )}
        <TextLink href={managePage} external>
          {`Is one missing? Add it on ${label}`}
        </TextLink>
      </div>
    </div>
  );
}
