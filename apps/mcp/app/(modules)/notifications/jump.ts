/** Longer than any page takes to open. */
const JUMP_MS = 10_000;

let jumpedAt: number | undefined;

/** The app is about to open another page, and the owner didn't ask it to. */
export function noteJump(): void {
  jumpedAt = Date.now();
}

/** Whether the page that opens now came by itself. */
export const isJump = (): boolean =>
  jumpedAt !== undefined && Date.now() - jumpedAt < JUMP_MS;

/** The next page doesn't. */
export function endJump(): void {
  jumpedAt = undefined;
}
