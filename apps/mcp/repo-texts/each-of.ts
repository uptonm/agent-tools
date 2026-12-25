/** Does something with each item, a few at a time and in order. After the first one that fails, it starts no more. */
export async function eachOf<Item>(
  items: readonly Item[],
  atOnce: number,
  run: (item: Item) => Promise<void>,
): Promise<void> {
  const left = items.values();
  let isOver = false;
  async function work() {
    for (const item of left) {
      if (isOver) return;
      try {
        await run(item);
      } catch (error) {
        isOver = true;
        throw error;
      }
    }
  }
  await Promise.all(Array.from({ length: atOnce }, work));
}
