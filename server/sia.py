"""The only place the server runs the `sia` command line, with a list of arguments and no shell. Which arguments are allowed is decided in
commands.py and, for an Order kept in the home, in add_order()."""
import os
import uuid
from dataclasses import dataclass

from server.files import write_private
from server.programs import MB, last_line, outlives, run
from server.shape import fits, read_json, whole
from server.source import Unread

SECONDS = 60
PRINTED_MAX = 64 * MB  # a request that changes a very long Order takes several MiB alone, and one must not hide the others
SAID_MAX = 4000
UNKNOWN = 2  # what `sia` ends with when it does not know a command or an option, and when it does not have what was named


def _cut(words):
    return f"{words[:SAID_MAX]}…" if len(words) > SAID_MAX else words


class SiaFailed(Unread):
    """Why it failed. SIA prints a refusal as it prints an answer, and all of it counts; of an error output, which is a usage text or a trace
    of the program, the last line does. `late`: SIA was stopped after its time, and what it did until then is not known. `code` is the one
    that it ended with, and `printed` all that it printed."""

    def __init__(self, why, *, late=False, code=None, printed=""):
        super().__init__(_cut(why))
        self.late, self.code, self.printed = late, code, printed


def why_of(failed):
    return "SIA did not answer in time." if failed.late else f"{str(failed).removesuffix('.')}."


def object_in(printed, shape):
    """The object that SIA printed, or None when it printed something else."""
    try:
        said = read_json(printed)
    except (ValueError, RecursionError):
        return None
    return said if fits(said, shape) else None


@dataclass(frozen=True)
class Sia:
    """SIA's program for one home. SIA_HOME names the home too: else SIA ends each answer with how to write its commands for this home, which
    the page does by itself."""

    bin: str
    home: str
    env: dict

    def run(self, *args, seconds=SECONDS, held=None, given=None):
        """What it printed. Raises SiaFailed. With `held` (programs.py) it ends with the server. What changes something in the home goes on to its end.
        `given` is what it reads on its standard input."""
        try:
            ended = (held.run if held else run)([self.bin, "--home", self.home, *args], env={**self.env, "SIA_HOME": self.home}, seconds=seconds, most=PRINTED_MAX, given=given)
        except OSError as e:
            raise SiaFailed(f"cannot run {self.bin} ({'no such program' if isinstance(e, FileNotFoundError) else e.strerror})") from None
        if ended.late:
            raise SiaFailed(f"sia {args[0]} did not finish in {seconds:g} seconds", late=True, printed=ended.out)
        if ended.code == 0 and not ended.long:
            return ended.out
        how = f"ended with code {ended.code}" if ended.code > 0 else "was stopped"
        why = [ended.out.strip(), last_line(ended.err)] if not ended.long else [f"sia {args[0]} printed more than this page can take"]
        raise SiaFailed("\n".join(w for w in why if w) or f"sia {args[0]} {how}", code=ended.code, printed=ended.out)

    def renew(self):
        """Has SIA put its page in the place of this one, when it is another (renew.py). Its exit code, or None when it did not start."""
        try:
            return outlives([self.bin, "--home", self.home, "open", "--renew"], env={**self.env, "SIA_HOME": self.home})
        except OSError:
            return None

    def kernel(self):
        """Stands for the Kernel that answers for this home, so that it is asked only once what it knows. bin/sia hands each command to the one
        that this file names. Without the file it is the code beside it, where console.py names the page."""
        try:
            with open(os.path.join(self.home, "kernel/kernels/current.json"), "rb") as f:
                current = f.read()
        except OSError:
            current = None
        beside = os.path.join(os.path.dirname(os.path.dirname(os.path.realpath(self.bin))), "kernel")
        return self.bin, current, *(_changed(os.path.join(beside, name)) for name in ("cli.py", "console.py"))

    def add_order(self, folder, place, title, body, seconds=SECONDS):
        """Files an Order in a home that keeps its own. `sia` reads the text from a file: a private one in `folder`, gone afterwards."""
        file = os.path.join(folder, f"order-{uuid.uuid4()}.md")
        try:
            write_private(file, whole(body).encode())
        except OSError as e:
            raise Unread(f"Its text could not be written to {folder}: {e.strerror}") from None
        try:
            project = [] if place["id"] == "sia" else [f"--project={place['id']}"]
            return self.run("order", "add", *project, f"--title={title}", f"--body-file={file}", seconds=seconds)
        finally:
            os.remove(file)


def _changed(file):
    try:
        return os.stat(file).st_mtime_ns
    except OSError:
        return None


def said_of(printed):
    """What the owner is shown of a command that succeeded: all it said. What an answer led to comes after the word on the answer."""
    return _cut(printed.strip()) or "(the command printed nothing)"


class OncePerKernel:
    """Something that a SIA may be too old for: it is not asked for that again until another Kernel answers for the home."""

    def __init__(self):
        self._too_old = None

    def knows(self, sia):
        return sia.kernel() != self._too_old

    def lacks(self, sia):
        self._too_old = sia.kernel()
