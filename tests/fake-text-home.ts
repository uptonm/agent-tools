import { randomUUID } from "node:crypto";
import { NotAgain } from "../apps/mcp/decisions/kind";
import type { CurrentText, Home, NextText } from "../apps/mcp/suggestions/home";

/** Texts in memory, which behave as a repo does: each save makes a new version, and says whose it is. */
export class FakeHome implements Home {
  readonly kind: string = "fake";
  readonly noun = "spec";
  readonly texts = new Map<string, CurrentText>();
  readonly saved: NextText[] = [];
  /** What goes wrong with the next save: before it's done, or after. */
  fails: "before" | "after" | "for good" | undefined;
  isDown = false;
  /** Each look and save takes up to this many milliseconds. */
  slow = 0;
  /** Runs in the middle of the next look at a text. */
  whileReading: (() => Promise<unknown>) | undefined;
  /** Runs in the middle of the next save, such as somebody who's faster. */
  whileSaving: (() => Promise<unknown>) | undefined;
  /** Runs once the next one is saved, before the save says so. */
  afterSaving: (() => Promise<unknown>) | undefined;

  constructor(readonly names: Readonly<Record<string, string>> = {}) {}

  /** As a repo does it: by the file's name, unless the text says how it's called. */
  async nameOf(_: string, place: string) {
    return this.names[place] ?? place;
  }

  put(place: string, text: string) {
    this.texts.set(place, { text, version: randomUUID() });
  }

  async #work() {
    if (this.isDown) throw new Error("The repo doesn't answer.");
    if (this.slow) await Bun.sleep(Math.random() * this.slow);
  }

  async read(_: string, place: string) {
    await this.#work();
    const { whileReading } = this;
    this.whileReading = undefined;
    await whileReading?.();
    return this.texts.get(place);
  }

  async isSaved(_userId: string, _place: string, id: string) {
    await this.#work();
    return this.saved.some((one) => one.id === id);
  }

  async save(_: string, place: string, next: NextText) {
    const { fails, whileSaving, afterSaving } = this;
    this.fails = undefined;
    this.whileSaving = undefined;
    this.afterSaving = undefined;
    await this.#work();
    await whileSaving?.();
    if (fails === "before") throw new Error("No way there.");
    if (fails === "for good")
      throw new NotAgain("The repo is archived.", "ours");
    if (this.texts.get(place)?.version !== next.version) return false;
    this.put(place, next.text);
    this.saved.push(next);
    await afterSaving?.();
    if (fails === "after") throw new Error("No way back.");
    return true;
  }
}
