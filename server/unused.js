// Says when nobody uses the server any more (`--until-unused`). One that no terminal shows would otherwise run until the computer is off.
const TICK_MS = 1000;

/**
 * Calls `end` once `minutes` have passed without a `used()`. It counts the ticks of a timer and never reads the clock: a timer does not
 * tick while the computer sleeps, so a night's sleep is not time in which nobody came.
 */
export function whenUnused(minutes, end, every = setInterval) {
  let ticks = 0;
  const timer = every(() => {
    if (++ticks * TICK_MS < minutes * 60 * 1000) return;
    clearInterval(timer);
    end();
  }, TICK_MS);
  return { used: () => (ticks = 0), stop: () => clearInterval(timer) };
}
