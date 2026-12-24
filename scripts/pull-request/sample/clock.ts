import { useClock } from "../../../tests/fake-clock";

/**
 * Every version is shown at this moment. The clock is so slow that everything
 * happens within seconds, however long it really takes: so it's always "Just
 * now", and never "2 min ago" for one version and "3 min ago" for the other.
 */
export const CLOCK = {
  shows: Date.parse("2027-01-14T15:20:00Z"),
  from: Date.now(),
  slower: 50,
};

useClock(CLOCK);
