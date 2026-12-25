/** Runs so many at once. The others wait, and go on in their order. */
export function atMost(many: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <Result>(run: () => Promise<Result>): Promise<Result> => {
    if (running < many) running++;
    else await new Promise<void>((goOn) => waiting.push(goOn));
    try {
      return await run();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
