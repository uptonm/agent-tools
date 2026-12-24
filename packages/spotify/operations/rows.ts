import { z } from "zod";

/** Spotify leaves gaps in its lists: null, or an item without an id. */
const gapSchema = z.object({ id: z.null().optional() }).nullable();

/** A list without its gaps. Anything else unexpected is still an error. */
export const rowsOf = <Row extends z.ZodType<{ id: string }>>(row: Row) =>
  z
    .array(z.union([row, gapSchema]))
    .transform((rows) =>
      rows.flatMap((item) => (item?.id ? [item as z.output<Row>] : [])),
    );

export const pageOf = <Row extends z.ZodType<{ id: string }>>(row: Row) =>
  z.object({ items: rowsOf(row), total: z.number() });
