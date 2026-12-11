/**
 * Showing a one-time code (K-306 part 4, #183): the web app's detail, the extension's popup and
 * its inline menu show the same code the same way. The code itself is worked out by
 * `totpCode` in @kennwort/core; here is only the clock that says when to work it out again, and
 * the two groups a person reads it in.
 */
import { createSignal, onSettled } from "solid-js";

/** "287082" as "287 082", "94287082" as "9428 7082" */
export const groupedCode = (code: string) => {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)} ${code.slice(half)}`;
};

/**
 * The time (milliseconds), read anew at the start of every whole second while the component is
 * there, so a new code shows the moment its step begins, not up to a second later (review of
 * K-306 part 4a)
 */
export const createSecondClock = (now: () => number = Date.now) => {
  const [time, setTime] = createSignal(now());
  onSettled(() => {
    const timer: { id?: ReturnType<typeof setTimeout> } = {};
    const tick = () => {
      setTime(now());
      timer.id = setTimeout(tick, 1000 - (now() % 1000));
    };
    timer.id = setTimeout(tick, 1000 - (now() % 1000));
    return () => clearTimeout(timer.id);
  });
  return time;
};
