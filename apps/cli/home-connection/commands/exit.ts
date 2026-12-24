/** What a program can tell from the exit code. */
export const EXIT = {
  /** It works, or was done. */
  works: 0,
  /** Something failed, or nothing was changed. */
  failed: 1,
  /** This machine is ready. The owner still has to do something on the website. */
  upToOwner: 2,
} as const;
