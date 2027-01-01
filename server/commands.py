"""What a click may ask SIA for, and whether that may be handed to it. The page tells a person the same before it sends anything, by the
same rules in src/waiting.js; test/rules.test.js holds the two together."""
import re

from server.shape import number, text

TEXT_MAX = 8000
TITLE_MAX = 200
ORDER_BODY_MAX = 20000
OLD_SIA = "This SIA is too old for the console to know what waits for you. To update it, run in the folder you cloned SIA into: git fetch --tags, then sia switch-kernel <tag> --repo . with the newest release's tag."

# A repository on GitHub, and the name of a project. Neither can pose as an option of a command. Matched whole, always: "$" lets a last line break pass
REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]*/[A-Za-z0-9._-]+")
PROJECT = re.compile(r"[a-z0-9][a-z0-9-]*")
ORDER = re.compile(r"(?:[a-z0-9][a-z0-9-]*)?#[1-9][0-9]{0,8}")
PLAIN = re.compile(r"[\w./:@%+=~-]+", re.ASCII)

ON_ITEM = {"answer", "accept", "reject"}
ON_ORDER = {"approve", "drop", "hold", "back", "first", "pause"}  # what came to SIA with them, together


class Refused(Exception):
    """Why nothing was sent. `status` is the one of the server's answer."""

    def __init__(self, why, status=400):
        super().__init__(why)
        self.status = status


def is_repo(v):
    return text(v) and REPO.fullmatch(v) is not None


def is_project(v):
    return text(v) and PROJECT.fullmatch(v) is not None


def is_here(repo):
    """Whether a project with this `repo` in its settings is a folder on this computer. SIA has the same rule (its kernel/desks.py), and nothing about
    such a project goes to GitHub."""
    return text(repo) and repo.lower().startswith("local/")


def is_own(v):
    """Whether this is what SIA calls a project that is a folder on this computer."""
    return is_here(v) and is_project(v.removeprefix("local/"))


def shell_word(word):
    """A word as a person has to type it in a shell. For the commands that a page shows; the server runs none through a shell."""
    return word if PLAIN.fullmatch(word) else "'" + word.replace("'", "'\\''") + "'"


def _empty(v):
    return v is None or (text(v) and not v.strip())


def argument(v, what):
    """The text as it may be handed to the command, as one argument."""
    if not text(v) or not v.strip():
        raise Refused(f"{what} is empty.")
    if len(v) > TEXT_MAX:
        raise Refused(f"{what} is too long (more than {TEXT_MAX} characters).")
    if "\0" in v:
        raise Refused(f"{what} contains a character that cannot be passed on.")
    if v.startswith("-"):
        raise Refused(f'{what} cannot start with "-": the command line would read it as an option.')
    return v


def words(v, what):
    """The person's own words, as one argument. They may begin with a dash, as a list does: with a blank before it, it is no option."""
    return argument(f" {v}" if text(v) and v.startswith("-") else v, what)


def sia_command(action, body):
    """The arguments for `sia`, after `--home <home>`, out of a fixed set of commands. Numbers are whole numbers, and text is one argument that nobody interprets."""
    b = body if isinstance(body, dict) else {}

    def item():
        if not number(b.get("n")):
            raise Refused("The number must be a whole number.")
        return str(b["n"])

    def order():
        if not (text(b.get("order")) and ORDER.fullmatch(b["order"])):
            raise Refused("The name of the Order must look like #4 or my-app#4.")
        return b["order"].removeprefix("#")  # SIA's own are written without the mark, as in `sia approve 4`

    def confirmed(what):
        if b.get("confirm") is not True:
            raise Refused(f"{what} needs the confirmation click.")

    def maybe(key, what, *before):
        return [] if _empty(b.get(key)) else [*before, words(b[key], what)]

    if action == "answer":
        return ["answer", item(), words(b.get("text"), "The answer")]
    if action == "accept":
        return ["accept", item(), *maybe("note", "The note")]
    if action == "reject":
        return ["reject", item(), words(b.get("reason"), "The reason for rejecting")]
    if action == "stop":
        confirmed("Stop")
        return ["stop"]
    if action == "start":
        confirmed("Start")
        return ["service", "start"]
    if action == "resume":
        return ["resume", item()]
    if action == "approve":
        return ["approve", order(), *maybe("note", "The note", "--note")]
    if action == "drop":
        return ["order", "drop", order(), *maybe("reason", "The reason")]
    if action in ("hold", "back", "first"):
        return ["order", action, order()]
    if action == "pause":
        if not isinstance(b.get("paused"), bool):
            raise Refused("Say whether to pause or to go on.")
        return ["pause", *maybe("why", "The reason")] if b["paused"] else ["unpause"]
    raise Refused("Not a command the console runs.")


NO_TESTS = "true"  # the command of a project that has no tests yet


def _is_folder(v):
    return text(v) and v.startswith(("/", "~/")) and "\0" not in v and len(v) <= TEXT_MAX


def onboard(given):
    """The arguments to connect a project that the person named. `target` is its folder, or SIA's own name for one that it has, or its repository on GitHub.
    With `from` "folder" it is a folder and nothing else, so that nobody looks for its name on GitHub. `name`, `check` and `same` are what the person
    answered. A repository goes by its address: SIA takes `ann/shop` for a folder where it finds one of that name."""
    g = given if isinstance(given, dict) else {}
    target, folder, name, check = g.get("target"), g.get("from") == "folder", g.get("name"), g.get("check")
    on_github = not folder and is_repo(target) and not is_here(target)
    if not (_is_folder(target) or on_github or (not folder and is_own(target))):
        raise Refused(f"Write the whole path of the folder. It begins with / or with ~/.{'' if folder else ' A repository on GitHub is written as owner/name.'}")
    if not _empty(name) and not is_project(name):
        raise Refused("The name of a project has small letters, digits and hyphens, such as my-app.")
    options = [] if _empty(name) else [f"--name={name}"]
    if not _empty(check):
        options.append(f"--check={argument(check, 'The command')}")
    return ["project", "onboard", f"https://github.com/{target}" if on_github else target, *options, *(["--same"] if g.get("same") is True else [])]


def first_commit(given):
    """The arguments to save the first version of the folder that the person named."""
    target = given.get("target") if isinstance(given, dict) else None
    if not _is_folder(target):
        raise Refused("Write the whole path of the folder. It begins with / or with ~/.")
    return ["project", "first-commit", target]


def _at(where):
    return "this SIA home" if where is None else where


def order_request(body, places):
    """An Order typed into the form: { place, title, body }. `repo` in it is the id of one of the places an Order can go to, and `where` the
    place the form showed for it."""
    b = body if isinstance(body, dict) else {}
    title, words = (b[key].strip() if text(b.get(key)) else "" for key in ("title", "body"))
    place = next((p for p in places if p["id"] == b.get("repo")), None)
    if place is None:
        raise Refused("Choose one of the registered projects.")
    if "where" not in b or place["where"] != b["where"]:
        shown = f", not to {_at(b['where'])}" if "where" in b else ""
        raise Refused(f"Orders for {place['name']} now go to {_at(place['where'])}{shown}. Nothing was filed; choose the project again.", 409)
    if not title:
        raise Refused("The Order needs a title.")
    if "\r" in title or "\n" in title:
        raise Refused("The title must be one line.")
    if len(title) > TITLE_MAX:
        raise Refused(f"The title is too long (more than {TITLE_MAX} characters).")
    if not words:
        raise Refused("The Order needs a body.")
    if len(words) > ORDER_BODY_MAX:
        raise Refused(f"The body is too long (more than {ORDER_BODY_MAX} characters).")
    return {"place": place, "title": title, "body": words}
