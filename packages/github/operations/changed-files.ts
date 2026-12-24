import { z } from "zod";

export const changedFileSchema = z.object({
  filename: z.string(),
  previous_filename: z.string().optional(),
  /** Such as added, modified, removed or renamed. */
  status: z.string(),
  additions: z.int(),
  deletions: z.int(),
  /** GitHub leaves it out for a picture, and for a very large change. */
  patch: z.string().optional(),
});

export const toChangedFile = (file: z.output<typeof changedFileSchema>) => ({
  path: file.filename,
  previousPath: file.previous_filename ?? null,
  status: file.status,
  additions: file.additions,
  deletions: file.deletions,
});
