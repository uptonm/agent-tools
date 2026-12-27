"use client";

import { Button, Icon, TextField } from "@agent-tools/design-kit";
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import styles from "./tasks/task-controls.module.css";

export interface Criterion<Field extends string> {
  field: Field;
  value: string;
  exclude: boolean;
}
export interface Facet {
  label: string;
  choices?: Readonly<Record<string, string>>;
  suggestions?: string[];
  single?: boolean;
}
type Suggestion = { label: string; choose: () => void };
const operator = (exclude: boolean) =>
  exclude ? "doesn't include" : "includes";

export function GuidedSearch<K extends string>({
  noun,
  query,
  chips,
  facets,
  filterQuery,
  commit,
  onPreview,
  preferenceKey,
  count,
  partial,
  placeholder,
  hideCount = false,
  fold = false,
  maxLength,
}: {
  noun: string;
  query: string;
  chips: Criterion<K>[];
  facets: Record<K, Facet>;
  filterQuery: (
    conditions: readonly Criterion<K>[],
    previous?: string,
  ) => string;
  commit: (target: string) => void;
  onPreview?: (query?: string) => void;
  preferenceKey: string;
  count: number;
  partial?: boolean;
  placeholder: string;
  hideCount?: boolean;
  fold?: boolean;
  maxLength?: number;
}) {
  type Field = K;
  type Condition = Criterion<K>;
  type Draft = { field: Field; exclude?: boolean };
  const display = ({ field, value }: Condition) =>
    facets[field].choices?.[value] ?? value;
  const describe = (chip: Condition) =>
    chip.field === "find"
      ? chip.value
      : `${facets[chip.field].label} ${operator(chip.exclude)} ${display(chip)}`;

  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft>();
  const freeValue =
    !draft || (draft.exclude !== undefined && !facets[draft.field].choices);
  const [editing, setEditing] = useState<number>();
  const [show, setShow] = useState(false);
  const [active, setActive] = useState(-1);
  const [notice, setNotice] = useState("");
  const input = useRef<HTMLDivElement>(null);
  const id = useId();
  // The shell scrolls inside its own frame. Leave enough room to move past
  // the search even for short lists, without intercepting touch gestures.
  useLayoutEffect(() => {
    if (!fold) return;
    const search = input.current?.closest("search");
    const frame = search?.closest<HTMLElement>(".scroll");
    const layout =
      search?.closest<HTMLElement>("[data-search-layout]") ??
      search?.parentElement?.parentElement;
    if (!frame || !layout || !search) return;
    const phone = matchMedia("(width <= 768px)");
    const measure = () => {
      if (!phone.matches) return;
      const bar = Number.parseFloat(getComputedStyle(search).scrollMarginTop);
      const space =
        search.offsetHeight +
        Number.parseFloat(getComputedStyle(layout).rowGap);
      layout.style.setProperty(
        "--tasks-min-height",
        `${frame.clientHeight - bar + space}px`,
      );
      return { bar, space };
    };
    // A saved view or a late font may wrap the chips after the first layout.
    // Follow the fold only until scrolling or focus has moved away from it.
    let foldedAt = 0;
    const observer = new ResizeObserver(() => {
      const size = measure();
      if (
        foldedAt &&
        Math.abs(frame.scrollTop - foldedAt) < 1 &&
        !search.contains(document.activeElement)
      ) {
        // Widening a phone layout should reveal the desktop search, but
        // never move someone who has already scrolled through the list.
        frame.scrollTop = foldedAt = size?.space ?? 0;
      } else {
        foldedAt = 0;
      }
    });
    observer.observe(search);
    observer.observe(frame);
    const initial = measure();
    if (
      initial &&
      !window.location.hash &&
      frame.scrollTop === 0 &&
      !search.contains(document.activeElement) &&
      search.getBoundingClientRect().top - frame.getBoundingClientRect().top <=
        initial.bar + 2
    ) {
      frame.scrollTop = foldedAt = initial.space;
    }
    return () => {
      observer.disconnect();
      layout.style.removeProperty("--tasks-min-height");
    };
  }, [fold]);
  useEffect(() => {
    const reset = () => {
      setText("");
      setDraft(undefined);
      setEditing(undefined);
      setShow(false);
      onPreview?.();
    };
    window.addEventListener("popstate", reset);
    return () => window.removeEventListener("popstate", reset);
  }, [onPreview]);
  const focus = () => input.current?.querySelector("input")?.focus();
  function start(next?: Draft, value = "", index?: number) {
    onPreview?.();
    setDraft(next);
    setText(value);
    setEditing(index);
    setActive(-1);
    setShow(true);
    setNotice("");
    focus();
  }
  function dismiss() {
    onPreview?.();
    setText("");
    setDraft(undefined);
    setEditing(undefined);
    setShow(false);
    setActive(-1);
  }
  function apply(next: Condition[]) {
    const target = filterQuery(next, window.location.search);
    dismiss();
    if (target !== window.location.search.slice(1)) commit(target);
    focus();
    setShow(false);
    setNotice("");
  }
  function updated(
    value: string,
    field: Field = draft?.field ?? ("find" as Field),
  ) {
    const next = chips.filter(
      (chip, index) =>
        index !== editing && !(facets[field].single && chip.field === field),
    );
    const exclude = draft?.exclude ?? false;
    if (
      !next.some(
        (chip) =>
          chip.field === field &&
          chip.exclude === exclude &&
          chip.value === value,
      )
    )
      next.push({ field, exclude, value });
    return next;
  }
  function add(value: string, field?: Field) {
    if (value.trim()) apply(updated(value, field));
  }
  function save() {
    try {
      const current = value && freeValue ? updated(value) : chips;
      if (current !== chips) apply(current);
      localStorage.setItem(preferenceKey, filterQuery(current));
      setNotice("Saved as the default on this browser");
    } catch {
      setNotice("This browser couldn't save your filters");
    }
  }
  const value = text.trim();
  const matches = (label: string) =>
    label.toLowerCase().includes(value.toLowerCase());
  const options: Suggestion[] = [];
  if (!draft) {
    if (value)
      options.push({
        label: `Search for “${value}”`,
        choose: () => add(value),
      });
    for (const field of Object.keys(facets) as Field[]) {
      if (field !== "find" && matches(facets[field].label))
        options.push({
          label: facets[field].label,
          choose: () => start({ field }),
        });
    }
  } else if (draft.exclude === undefined) {
    for (const exclude of [false, true]) {
      if (matches(operator(exclude)))
        options.push({
          label: operator(exclude),
          choose: () => start({ ...draft, exclude }, "", editing),
        });
    }
  } else if (value && freeValue) {
    options.push({ label: `Use “${value}”`, choose: () => add(value) });
  }
  for (const field of Object.keys(facets) as Field[]) {
    const { label, choices, suggestions } = facets[field];
    if (draft && (draft.field !== field || draft.exclude === undefined))
      continue;
    if (!draft && field !== "status") continue;
    for (const [key, word] of Object.entries(choices ?? {})) {
      if (matches(word) && !(draft?.exclude && key === "all"))
        options.push({
          label: draft ? word : `${label} · ${word}`,
          choose: () => add(key, field),
        });
    }
    for (const tag of suggestions ?? [])
      if (matches(tag) && tag !== value)
        options.push({ label: tag, choose: () => add(tag, field) });
  }
  const expanded = show && options.length > 0;
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    if (
      event.nativeEvent.isComposing ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    if (event.key === "Escape") {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key === "Backspace" && !text && draft) {
      event.preventDefault();
      if (draft.exclude === undefined || draft.field === "find") start();
      else start({ field: draft.field }, "", editing);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (show) options[Math.max(active, 0)]?.choose();
      else setShow(true);
      return;
    }
    if (
      (event.key === "ArrowUp" || event.key === "ArrowDown") &&
      options.length
    ) {
      event.preventDefault();
      const i =
        event.key === "ArrowDown"
          ? (active + 1) % options.length
          : active <= 0
            ? options.length - 1
            : active - 1;
      setActive(i);
      setShow(true);
      requestAnimationFrame(() =>
        document
          .getElementById(`${id}-${i}`)
          ?.scrollIntoView({ block: "nearest" }),
      );
    }
  }
  const status = chips.find((chip) => chip.field === "status");
  const label = status
    ? status.exclude
      ? describe(status)
      : display(status)
    : "All";
  return (
    <search
      id={`${noun}-search`}
      className={styles.tools}
      aria-label={`${noun} filters`}
      onFocusCapture={(event) => {
        const search = event.currentTarget;
        if (
          matchMedia("(width <= 768px)").matches &&
          search.getBoundingClientRect().top <
            Number.parseFloat(getComputedStyle(search).scrollMarginTop)
        ) {
          search.scrollIntoView({ block: "start" });
        }
      }}
    >
      <div className={styles.search} ref={input}>
        <Icon name="search" size={16} />
        <div className={styles.criteria}>
          {chips.map((chip, index) => (
            <span className={styles.chip} key={JSON.stringify(chip)}>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`Edit ${describe(chip)}`}
                onClick={() =>
                  start(
                    { field: chip.field, exclude: chip.exclude },
                    display(chip),
                    index,
                  )
                }
              >
                {chip.field === "status" && !chip.exclude
                  ? display(chip)
                  : describe(chip)}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                icon="x"
                aria-label={`Remove ${describe(chip)}`}
                onClick={() => apply(chips.filter((_, i) => i !== index))}
              />
            </span>
          ))}
          {draft && (
            <span className={styles.prompt}>
              {facets[draft.field].label}{" "}
              {draft.exclude === undefined ? "" : operator(draft.exclude)}
            </span>
          )}
          <TextField
            {...{
              role: "combobox",
              autoComplete: "off",
              maxLength,
              onFocus: () => setShow(true),
              onClick: () => setShow(true),
              onBlur: () => setShow(false),
              onKeyDown: onKey,
            }}
            aria-label={placeholder}
            aria-expanded={expanded}
            aria-controls={expanded ? id : undefined}
            aria-activedescendant={
              expanded && active >= 0 ? `${id}-${active}` : undefined
            }
            aria-autocomplete="list"
            placeholder={
              draft
                ? draft.exclude === undefined
                  ? "Choose an operator"
                  : "Choose or type a value"
                : chips.length
                  ? `Filter ${noun}s`
                  : placeholder
            }
            value={text}
            onChange={(event) => {
              const typed = event.currentTarget.value;
              setText(typed);
              if (freeValue)
                onPreview?.(
                  typed.trim()
                    ? filterQuery(updated(typed.trim()), query)
                    : undefined,
                );
              setActive(-1);
              setShow(true);
              setNotice("");
            }}
          />
        </div>
        <div className={styles.filterActions}>
          {chips.length > 1 && (
            <Button
              size="sm"
              variant="ghost"
              icon="x"
              aria-label={`Clear all ${noun} filters`}
              onClick={() => apply([])}
            />
          )}
          <Button
            size="sm"
            variant="ghost"
            icon={notice.startsWith("Saved") ? "check" : "star"}
            aria-label="Save current filters as default"
            title="Save current filters as default"
            onClick={save}
          />
        </div>
        {expanded && (
          <div
            className={styles.options}
            role="listbox"
            aria-label="Filter suggestions"
            id={id}
          >
            {options.map((option, index) => (
              <Button
                key={option.label}
                {...{
                  id: `${id}-${index}`,
                  role: "option",
                  tabIndex: -1,
                  onMouseDown: (event: React.MouseEvent) =>
                    event.preventDefault(),
                }}
                aria-selected={index === active}
                variant="ghost"
                onClick={option.choose}
              >
                {option.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <div className={styles.countsNote} role="status">
        {!hideCount && (
          <output aria-label={`${label} ${count}${partial ? " shown" : ""}`}>
            {count} {count === 1 ? noun : `${noun}s`}
          </output>
        )}
        {partial && <span>Counts show loaded tasks</span>}
        {notice && <span>{notice}</span>}
      </div>
    </search>
  );
}

export function SearchShortcut({ noun }: { noun: string }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      icon="search"
      aria-label={`Search ${noun}s`}
      className={styles.searchShortcut}
      onClick={() => {
        const field = document.querySelector<HTMLInputElement>(
          `#${noun}-search input`,
        );
        field?.focus({ preventScroll: true });
        field?.closest("search")?.scrollIntoView({ block: "start" });
      }}
    />
  );
}
