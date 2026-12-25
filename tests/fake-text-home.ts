import { randomUUID } from "node:crypto";
import { NotAgain } from "../apps/mcp/decisions/kind";
import type {
  Approved,
  CurrentText,
  Found,
  Home,
  MaybeSaved,
  NextText,
  Proposed,
} from "../apps/mcp/suggestions/home";

/** Texts in memory. It does what `home.ts` promises, and no more. */
export class FakeHome implements Home {
  readonly kind: string = "fake";
  readonly noun = "spec";
  readonly saved: NextText[] = [];
  readonly #places = new Map<string, CurrentText>();
  /** What was saved up to each version. */
  readonly #savedUpTo = new Map<string, Set<string>>();
  /** Where each one waits. */
  readonly #proposed = new Map<string, string>();
  /** What goes wrong with the next save: before it's done, or after. */
  fails: "before" | "after" | "for good" | undefined;
  isDown = false;
  /** Where the next ones wait to be taken over, instead of being saved. */
  link: string | undefined;
  /** What came of those there. */
  ended: "reworded" | "closed" | undefined;
  /** What the owner has approved, by itself and by the calls of `noteApproved`. */
  readonly approved: Approved[] = [];
  /** Nobody hears whether something was saved. */
  isSilent = false;
  /** Without a version, it doesn't know yet of what was saved. */
  isBehind = false;
  /** Each look and save takes up to this many milliseconds. */
  slow = 0;
  /** Runs in the middle of the next look at a text. */
  whileReading: (() => Promise<unknown>) | undefined;
  /** Each runs in the middle of one of the next saves, such as somebody who's faster. */
  readonly whileSaving: (() => Promise<unknown>)[] = [];
  /** Runs once the next one is saved, before the save says so. */
  afterSaving: (() => Promise<unknown>) | undefined;

  constructor(readonly names: Readonly<Record<string, string>> = {}) {}

  /** Without a name of its own, it's the one that somebody gave its file. */
  async nameOf(_: string, place: string) {
    const known = this.names[place];
    return { name: known ?? place, isApproved: known !== undefined };
  }

  /** Undefined when there's none. */
  textIn(place: string) {
    return this.#in(place).text;
  }

  /** Undefined takes it away. */
  put(place: string, text: string | undefined): CurrentText {
    const current = { text, version: randomUUID() };
    this.#places.set(place, current);
    this.#savedUpTo.set(
      current.version,
      new Set(this.saved.map(({ id }) => id)),
    );
    return current;
  }

  #in = (place: string) =>
    this.#places.get(place) ?? this.put(place, undefined);

  async #work() {
    if (this.isDown) throw new Error("The repo doesn't answer.");
    if (this.slow) await Bun.sleep(Math.random() * this.slow);
  }

  async read(_: string, place: string) {
    await this.#work();
    const { whileReading } = this;
    this.whileReading = undefined;
    await whileReading?.();
    return this.#in(place);
  }

  async find(
    _userId: string,
    _place: string,
    { id, version }: MaybeSaved,
  ): Promise<Found> {
    await this.#work();
    if (this.isSilent) throw new Error("The repo doesn't say.");
    const isSaved = version
      ? this.#savedUpTo.get(version)?.has(id)
      : !this.isBehind && this.saved.some((one) => one.id === id);
    if (isSaved) return { state: "saved" };
    const link = this.#proposed.get(id);
    return link
      ? { state: this.ended ?? "proposed", link }
      : { state: "nowhere" };
  }

  async noteApproved(_userId: string, _place: string, change: Approved) {
    this.approved.push(change);
  }

  async save(
    _: string,
    place: string,
    next: NextText,
  ): Promise<boolean | Proposed> {
    const { fails, afterSaving } = this;
    this.fails = undefined;
    this.afterSaving = undefined;
    const whileSaving = this.whileSaving.shift();
    await this.#work();
    await whileSaving?.();
    if (fails === "before") throw new Error("No way there.");
    if (fails === "for good") {
      throw new NotAgain("The repo is archived.", "ours");
    }
    if (this.#in(place).version !== next.version) return false;
    if (this.link) {
      this.#proposed.set(next.id, this.link);
      return { link: this.link };
    }
    this.saved.push(next);
    this.put(place, next.text);
    await afterSaving?.();
    if (fails === "after") throw new Error("No way back.");
    return true;
  }
}
