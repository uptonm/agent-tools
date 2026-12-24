/** `1 page`, `2 pages`, `1,165 files`. */
export const count = (number: number, one: string, more = `${one}s`) =>
  `${number.toLocaleString("en-US")} ${number === 1 ? one : more}`;
