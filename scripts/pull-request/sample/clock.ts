/**
 * Every version is shown at this moment. The clock is so slow that everything
 * happens in the same minute, however long it really takes: so it's always
 * "Just now", and never "2 min ago" for one version and "3 min ago" for the
 * other. The live freshness fixture uses wall-clock pacing for provider deadlines.
 */
export const CLOCK = {
  shows: Date.parse("2026-12-26T15:20:00Z"),
  from: Date.now(),
  slower: 10,
};
