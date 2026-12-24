/** Enough for a few words, and short enough for a card on a phone. */
export const MOST_IN_NAME = 40;
export const MOST_IN_ABOUT = 80;

export const NAME_TAKEN = "There's already a preset with this name.";

const textIn = (form: FormData, field: string) =>
  String(form.get(field) ?? "")
    .replaceAll(/\s+/g, " ")
    .trim();

/** What a preset is called and what it's for, or what's wrong with that. */
export function readAbout(
  form: FormData,
): { name: string; about: string } | string {
  const name = textIn(form, "name");
  const about = textIn(form, "about");
  if (!name) return "Give it a name.";
  if (name.length > MOST_IN_NAME || about.length > MOST_IN_ABOUT) {
    return `Keep the name under ${MOST_IN_NAME} letters, and what it's for under ${MOST_IN_ABOUT}.`;
  }
  return { name, about };
}
