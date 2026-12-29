"""The command line and the settings file: which SIA home the console shows, how, and where it keeps its own state for that home."""
import argparse
import hashlib
import json
import math
import os
import re

from server.chat import has_messages
from server.commands import shell_word
from server.home import is_home
from server.settings import NotStarted, is_port, read_settings, settings_file, settings_for

NAME_A_HOME = """name your SIA home, the folder that `sia start` made:

    python3 server/main.py --home ~/sia-home

No home yet? In your clone of SIA, `bin/sia start <your project's folder>` makes one.
`bin/sia demo` makes a sample home and needs no account."""


class _Parser(argparse.ArgumentParser):
    def error(self, message):
        raise NotStarted(message)


def _parse(argv):
    parser = _Parser(add_help=False, allow_abbrev=False)
    for name in ("--home", "--sia", "--state", "--port", "--ports", "--until-unused"):
        parser.add_argument(name)
    parser.add_argument("--keep-key", action="store_true")
    parser.add_argument("unexpected", nargs="*")
    return parser.parse_args(argv)


def _real(path):
    try:
        return os.path.realpath(path, strict=True)
    except OSError:
        return os.path.abspath(path)


def _number(given, of):
    try:
        return of(given)
    except ValueError:
        return -1


def start_options(argv, *, env, cwd, user_home):
    """What the server needs, by name: home, sia, stateDir, port (None: none named), ports (tried first then, in this order), untilUnused
    (minutes, or None), keepKey (whether the key comes on the standard input), liveJson, …: the settings with the command line over them, and
    `unused`, a line on what in the settings file's folder does not count for this home, or None. The home is --home, else the settings file's,
    else SIA_HOME as for `sia` itself. The home the settings file names has its chat and data beside that file; any other gets a folder of its
    own under homes/."""
    said = _parse(argv)
    if said.unexpected:
        raise NotStarted(f'unexpected "{said.unexpected[0]}". To name a home: python3 server/main.py --home {shell_word(said.unexpected[0])}')

    def at(path):
        return _real(os.path.join(env.get("INIT_CWD") or cwd, user_home + path[1:] if path == "~" or path.startswith("~/") else path))

    base = at(said.state) if said.state else os.path.join(user_home, ".sia-console")
    in_file = read_settings(base)
    named = next((h for h in (said.home, in_file.get("siaHome")) if h is not None), env.get("SIA_HOME") or None)
    if named is None:
        raise NotStarted(NAME_A_HOME)
    home = at(named)
    if not is_home(home):
        inside = os.path.join(home, "sia-home")
        hint = f" The home is {inside}:\n\n    python3 server/main.py --home {shell_word(inside)}" if is_home(inside) else ""
        raise NotStarted(f"{home} is not a SIA home: it has no kernel/config.json.{hint}")
    sia = None
    if said.sia is not None:
        path = at(said.sia)
        sia = next((p for p in (os.path.join(path, "bin/sia"), path) if os.path.isfile(p)), None)
        if sia is None:
            raise NotStarted(f"{path} has no bin/sia: --sia is the folder you cloned SIA into")
    port = None if said.port is None else _number(said.port, int)
    if port is not None and not is_port(port):
        raise NotStarted("--port must be a whole number from 0 to 65535")
    until_unused = None if said.until_unused is None else _number(said.until_unused, float)
    if until_unused is not None and not 0 < until_unused < math.inf:
        raise NotStarted("--until-unused must be a number of minutes, more than 0")

    its_home = _real(in_file["siaHome"]) if in_file.get("siaHome") else None
    settings, left = settings_for(in_file, its_home == home)
    state = base if its_home == home else folder_of(home, base)
    return {
        **{k: v for k, v in settings.items() if k not in ("siaHome", "siaBin")},
        "home": home,
        "sia": sia or settings["siaBin"],
        "stateDir": state,
        "port": settings["port"] if port is None else port,
        "ports": [] if said.ports is None else kept_for(home, said.ports),
        "untilUnused": until_unused,
        "keepKey": said.keep_key,
        "liveJson": settings["liveJson"] or os.path.join(state, "live.json"),
        "unused": _unused_line(base, home, its_home, left),
    }


def _hash(home):
    return hashlib.sha256(os.fsencode(home))


def folder_of(home, base):
    return os.path.join(base, "homes", f"{os.path.basename(home)}-{_hash(home).hexdigest()[:8]}")


def kept_for(home, given):
    """The ports of a range such as "48630-48639", from this home's own place in it on. So a home has the same address at each start, while that is free."""
    ends = re.fullmatch(r"([0-9]{1,5})-([0-9]{1,5})", given)
    first, last = (int(ends[1]), int(ends[2])) if ends else (0, 0)
    n = last - first + 1
    if not (first > 0 and is_port(last) and n > 0):
        raise NotStarted("--ports must be a range of ports such as 48630-48639")
    own = int.from_bytes(_hash(home).digest()[:4], "big") % n
    return [first + (own + k) % n for k in range(n)]


def _unused_line(base, home, its_home, left):
    """What lies beside the settings file and does not count for this home, or None. When the file names no home, a chat there is from before
    homes had folders of their own; when it names another, the chat is that one's."""
    file, chat = settings_file(base), os.path.join(base, "chat.json")
    its, are, they = ", ".join(left), *(("is", "it counts") if len(left) == 1 else ("are", "they count"))
    if its_home:
        return f"{file} is about {its_home}, so its {its} {are} not used here." if left else None
    key = f'"siaHome": {json.dumps(home, ensure_ascii=False)}'
    earlier = has_messages(chat)
    if left:
        return f"{file} names no home, so its {its} {are} not used. Add {key} to it, and {they} for this home." + (f" An earlier chat, in {chat}, then comes back too." if earlier else "")
    if not earlier:
        return None
    return f"An earlier chat is in {chat}; this home has its own. To bring it back, " + (f"add {key} to {file}." if os.path.isfile(file) else f"write {{{key}}} to {file}.")
