/** A clock that shows `shows` at the real time `from`, and goes on `slower` times slower. */
export interface Clock {
  shows: number;
  from: number;
  slower: number;
}

/**
 * Gives a process, or a page, this clock. Timers still take as long as they
 * say, so whatever waits for something still does.
 */
export function useClock({ shows, from, slower }: Clock) {
  const RealDate = Date;
  const now = () => Math.floor(shows + (RealDate.now() - from) / slower);
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, given, newTarget) =>
      Reflect.construct(target, given.length > 0 ? given : [now()], newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, name, receiver) =>
      name === "now" ? now : Reflect.get(target, name, receiver),
  });
}

/** For a database. New tables take it from here too, as long as this runs before they're made. */
export const databaseWithClock = (
  name: string,
  { shows, from, slower }: Clock,
) => `
  create function public.now() returns timestamptz language sql stable as $$
    select to_timestamp(${shows / 1000}) + (pg_catalog.now() - to_timestamp(${from / 1000})) / ${slower}
  $$;
  alter database ${name} set search_path = public, pg_catalog;`;

/** For the environment of a process that this is preloaded into. */
export const clockSettings = (clock: Clock) => ({
  FAKE_CLOCK: JSON.stringify(clock),
});

// biome-ignore lint/correctness/useHookAtTopLevel: it's no React hook, it only sounds like one
if (process.env.FAKE_CLOCK) useClock(JSON.parse(process.env.FAKE_CLOCK));
