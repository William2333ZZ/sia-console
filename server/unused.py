"""Says when nobody uses the server any more (`--until-unused`). One that no terminal shows would otherwise run until the computer is off."""
import threading

TICK = 1  # second


class Unused:
    """Calls `end` once `minutes` have passed without a used(). It counts the ticks of a clock that does not tick while the computer sleeps, so a
    night's sleep is not time in which nobody came. used() comes from any thread; tick() from one."""

    def __init__(self, minutes, end):
        self._most, self._end = minutes * 60 / TICK, end
        self._ticks = 0

    def start(self):
        threading.Thread(target=self._count, daemon=True).start()

    def _count(self):
        wait = threading.Event().wait
        while not self.tick():
            wait(TICK)

    def used(self):
        self._ticks = 0

    def seconds(self):
        """For how long nobody came."""
        return self._ticks * TICK

    def tick(self):
        """Whether that was the last one."""
        self._ticks += 1
        if self._ticks < self._most:
            return False
        self._end()
        return True
