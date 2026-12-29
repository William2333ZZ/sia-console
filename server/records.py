"""What the exporter wrote about SIA's Runs, live.json, as the page gets it."""
from server.files import UNREADABLE, FileReader
from server.issues import why_unreadable
from server.shape import Maybe, fits, list_of, text
from server.source import Heard

# Each round of the exporter writes these anew while a Run is at work, for a page that draws the last hour. This page makes nothing of them
MOVING = {"generated_at", "window"}
OF_SEATS = {"segments", "current"}
EACH = Maybe(lambda v: v is None or list_of({})(v))  # the page goes through these one by one
RECORDS = {"runs": EACH, "older_runs": EACH, "orders": EACH}


def _heard(live):
    if not fits(live, RECORDS):
        return Heard(error="The data about SIA's Runs could not be read: the file holds something else")
    seats = live.get("seats")
    still = {k: v for k, v in live.items() if k not in MOVING}
    if isinstance(seats, list):
        still["seats"] = [{k: v for k, v in s.items() if k not in OF_SEATS} if isinstance(s, dict) else s for s in seats]
    return Heard(still, live.get("generated_at"))


def _objects(v):
    return [x for x in v if isinstance(x, dict)] if isinstance(v, list) else []


class Records:
    def __init__(self, live_json):
        self._file, self._reader = live_json, FileReader()

    def heard(self):
        """The data, `at` being its own `generated_at`."""
        try:
            return self._reader.read(self._file, _heard)
        except FileNotFoundError:
            return Heard(error="The data about SIA's Runs is not there yet.")
        except UNREADABLE as e:
            return Heard(error=f"The data about SIA's Runs could not be read: {why_unreadable(e)}")

    def at_work(self):
        """The Runs at work, {id: the program it works with, or None}, and all the programs that SIA works with."""
        live = self.heard().value or {}
        programs = {s.get("id"): s.get("harness") for s in _objects(live.get("seats")) if text(s.get("harness"))}
        return {r["id"]: programs.get(r.get("seat")) for r in _objects(live.get("runs")) if r.get("state") == "running" and text(r.get("id"))}, set(programs.values())
