import type { Criterion, Facet } from "./guided-search";

export type Fields = Record<string, Facet>;
export type Values = Record<string, string | readonly string[]>;
type Chip = Criterion<string>;

function key(field: string, exclude: boolean) {
  if (field === "find") return "q";
  return exclude
    ? `not${field.charAt(0).toUpperCase()}${field.slice(1)}`
    : field;
}

export function directoryFilters(facets: Fields, query: string) {
  const params = new URLSearchParams(query);
  const chips: Chip[] = [];
  for (const [field, facet] of Object.entries(facets)) {
    for (const exclude of [false, true]) {
      if (exclude && field === "find") continue;
      const values = params
        .getAll(key(field, exclude))
        .map((value) => value.trim());
      for (const value of new Set(values)) {
        if (!value || (facet.choices && !Object.hasOwn(facet.choices, value)))
          continue;
        chips.push({ field, value, exclude });
      }
    }
  }
  return chips;
}

export function directoryQuery(
  facets: Fields,
  chips: readonly Chip[],
  previous = "",
) {
  const params = new URLSearchParams(previous);
  for (const field of Object.keys(facets)) {
    params.delete(key(field, false));
    params.delete(key(field, true));
  }
  params.delete("filters");
  for (const { field, exclude, value } of chips) {
    params.append(key(field, exclude), value);
  }
  // A cleared search is a deep link too. Saved filters apply only on bare visits.
  if (!chips.length) params.set("filters", "all");
  return params.toString();
}

export function directoryMatcher(facets: Fields, chips: readonly Chip[]) {
  const words = chips
    .filter(({ field }) => field === "find")
    .flatMap(({ value }) => value.toLowerCase().split(/\s+/));
  const filters = chips.filter(({ field }) => field !== "find");
  function matchesFields(fields: Values) {
    return filters.every(({ field, value, exclude }) => {
      const actual = fields[field] ?? [];
      const values = typeof actual === "string" ? [actual] : actual;
      return (
        values.some((candidate) =>
          facets[field]?.choices
            ? candidate === value
            : candidate.toLowerCase().includes(value.toLowerCase()),
        ) !== exclude
      );
    });
  }
  function matches(text: string, fields: Values) {
    const source = text.toLowerCase();
    return (
      words.every((word) => source.includes(word)) && matchesFields(fields)
    );
  }
  return { words, matches, matchesFields };
}
