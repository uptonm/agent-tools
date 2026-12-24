/** Works through a list, on a few at the same time. The results are in the list's order. */
export async function inParallel<T, Result>(
  items: readonly T[],
  atOnce: number,
  work: (item: T, worker: number) => Promise<Result>,
): Promise<Result[]> {
  const results: Result[] = [];
  const left = items.entries();
  await Promise.all(
    Array.from({ length: atOnce }, async (_, worker) => {
      for (const [index, item] of left) {
        results[index] = await work(item, worker);
      }
    }),
  );
  return results;
}
