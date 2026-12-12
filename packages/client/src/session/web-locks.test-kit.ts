/** Web Locks as a browser has them for one origin, for tests: one holder of a name at a time */
export const withWebLocks = async (run: () => Promise<void>) => {
  let tail: Promise<unknown> = Promise.resolve();
  const locks = {
    request: (_name: string, task: () => Promise<unknown>) => {
      const result = tail.then(task);
      tail = result.catch(() => undefined);
      return result;
    },
  };
  Object.defineProperty(navigator, "locks", { value: locks, configurable: true });
  try {
    await run();
  } finally {
    Reflect.deleteProperty(navigator, "locks");
  }
};
