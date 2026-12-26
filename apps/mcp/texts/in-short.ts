import { quoted } from "../notify/quoted";
import { compare, isSame, type Step } from "./compare";
import { paragraphsOf } from "./paragraphs";

/** As many characters of one version of a paragraph as a line has room for. */
const MOST_OF_ONE = 120;
/** How much of what stays is in front of the first word that changed. */
const IN_FRONT = 30;

const count = (many: number, what: string) => many > 0 && `${many} ${what}`;

/** From a little before the first difference on, so that two long versions don't look the same. */
function fromDifference(before: string, after: string): [string, string] {
  let at = 0;
  while (at < before.length && before[at] === after[at]) at++;
  const from = at > IN_FRONT * 2 ? before.lastIndexOf(" ", at - IN_FRONT) : 0;
  const cut = (text: string) =>
    quoted(from > 0 ? `…${text.slice(from + 1)}` : text, MOST_OF_ONE);
  return [cut(before), cut(after)];
}

/** "changed", with what it was and is, or only what's new or gone. */
function inWords({ before, after }: Step): string {
  if (before && after) {
    const [was, is] = fromDifference(before.text, after.text);
    return `changed: ${was} becomes ${is}.`;
  }
  return after
    ? `new: ${quoted(after.text, MOST_OF_ONE)}.`
    : `gone: ${quoted(before?.text ?? "", MOST_OF_ONE)}.`;
}

/** What's different between two versions of a text, in a line: how many paragraphs, and the first of them. */
export function changeInShort(before: string, after: string): string {
  const steps = compare(before, after).steps.filter((step) => !isSame(step));
  const [first] = steps;
  if (!first) return "Only empty lines or spaces are different.";
  if (steps.length === 1) return `1 paragraph ${inWords(first)}`;
  const changed = steps.filter((step) => step.before && step.after).length;
  const added = steps.filter((step) => !step.before).length;
  const many = [
    count(changed, "changed"),
    count(added, "new"),
    count(steps.length - changed - added, "gone"),
  ].filter(Boolean);
  return `${steps.length} paragraphs: ${many.join(", ")}. The first ${inWords(first)}`;
}

/** What a text says first, after its title. */
export function beginningOf(text: string): string {
  const [first, second] = paragraphsOf(text);
  const start = first && /^#/.test(first.text) ? (second ?? first) : first;
  return quoted(start?.text ?? "", MOST_OF_ONE);
}
