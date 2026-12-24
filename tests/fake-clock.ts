/**
 * Lets a process, or a page, tell another time than it is. The time goes on
 * from there as usual, so whatever waits for something still does.
 */
export function shiftClock(milliseconds: number) {
  const RealDate = Date;
  const now = () => RealDate.now() + milliseconds;
  globalThis.Date = new Proxy(RealDate, {
    construct: (target, given, newTarget) =>
      Reflect.construct(target, given.length > 0 ? given : [now()], newTarget),
    apply: () => new RealDate(now()).toString(),
    get: (target, name, receiver) =>
      name === "now" ? now : Reflect.get(target, name, receiver),
  });
}

/** For a database. New tables take it from here too, as long as this runs before they're made. */
export const shiftedDatabase = (name: string, milliseconds: number) => `
  create function public.now() returns timestamptz language sql stable as
    $$ select pg_catalog.now() + interval '${milliseconds} milliseconds' $$;
  alter database ${name} set search_path = public, pg_catalog;`;

// Set when this is preloaded into another process.
const { CLOCK_SHIFT } = process.env;
if (CLOCK_SHIFT) shiftClock(Number(CLOCK_SHIFT));
