"""What a SIA home says about itself: SIA's own program, where its Orders go, its goal repository.
It is read again on every use, so a project connected later shows up by itself, and it is never written."""
import os
import re

from server.commands import is_here, is_project, is_repo, shell_word
from server.files import UNREADABLE, read_file
from server.shape import text

HIDES_A_FAILURE = re.compile(r"\|\|?|;|\n|(?<![&<>])&>?(?!&)")
QUOTED = re.compile(r"""\\.|'[^']*'|"(?:\\.|[^"\\])*\"""", re.S)


def _object(v):
    return v if isinstance(v, dict) else {}


def _repo(v):
    return v if is_repo(v) else None


def is_home(folder):
    """SIA's own test for a home: this file is there."""
    return os.path.isfile(os.path.join(folder, "kernel/config.json"))


def _program_in(folder):
    """bin/sia in a clone of SIA, or None when the folder is something else."""
    program = os.path.join(folder, "bin/sia")
    return program if os.path.isfile(program) and os.path.exists(os.path.join(folder, "kernel")) else None


def _find_sia(home, beside):
    """SIA's program for this home. A home records its clone and its Kernel only once a Kernel was stored in it; one made by `sia start` has
    neither, so the last try is `beside`, a clone of SIA next to the console's own folder."""
    kernels = os.path.join(home, "kernel/kernels")
    try:
        store = _object(read_file(os.path.join(kernels, "current.json")))
    except UNREADABLE:
        store = {}
    recorded = text(store.get("repo")) and _program_in(store["repo"])
    stored = os.path.join(kernels, store["current"], "bin/sia") if text(store.get("current")) else None
    return recorded or (stored if stored and os.path.isfile(stored) else None) or (beside and _program_in(beside)) or None


def _projects(config):
    """The projects of a home, as (name, what its settings say)."""
    return [(name, p) for name, p in _object(config.get("projects")).items() if name != "sia" and is_project(name) and isinstance(p, dict)]


def _command(check):
    """The command that tests a project, as a person types it. SIA keeps it in words, and one that needs a shell as what that shell gets (its
    kernel/project_tree.py)."""
    if not isinstance(check, list) or not check or not all(map(text, check)):
        return None
    script = check[2] if len(check) == 3 and check[:2] == ["sh", "-c"] else ""
    return script if script and not HIDES_A_FAILURE.search(QUOTED.sub("x", script)) else " ".join(map(shell_word, check))


def _about(p):
    words, saves = {key: p[key].strip() for key in ("goal", "branch", "folder") if text(p.get(key)) and p[key].strip()}, p.get("saves", False)
    return {"goal": words.get("goal"), "branch": words.get("branch", "main"), "repo": _repo(p.get("repo")), "folder": words.get("folder"), "check": _command(p.get("check")),  # main is SIA's own default
            "saves": saves if isinstance(saves, bool) and is_here(p.get("repo")) else None}  # whether SIA saves a version of that folder before it uses it. One that was connected before SIA could do that has no word on it, and SIA does not


def _places(config):
    """The places an Order can go to, and so the whole list of what may be written to: { id, name, where, labels }. `where` is the GitHub
    repository SIA reads that project's Orders from, or None when the home keeps them itself."""
    github = _object(config.get("github"))
    local, on_github = github.get("kind") == "local", github.get("kind") == "gh"
    shared = _repo(github.get("repo")) if on_github else None
    places = []
    for name, p in sorted(_projects(config), key=lambda x: x[0]):
        here, own = local or (on_github and is_here(p.get("repo"))), on_github and p.get("queue") == "own"
        where = None if here else _repo(p.get("repo")) if own else shared
        if here or where:
            places.append({"id": name, "name": name, "where": where, "labels": [] if here or own else [f"project:{name}"]})
    return [*places, *([{"id": "sia", "name": "SIA itself", "where": shared, "labels": []}] if local or shared else [])]


def _queues(home, config):
    """SIA's queues, as the Kernel keeps them (its kernel/desks.py): its own, shared by the projects, and one for each project that has its Orders
    in a queue of its own. One that is a folder on this computer has that in each home on GitHub, whatever else its settings say. { name, projects, registered, repo, file, records, trusted }: `projects` are the ones whose issues are in it,
    `registered` are all of the home. The issues are in the GitHub repository `repo` or, where the home keeps them itself, in `file`; when the
    settings name neither, both are None. `records` is the folder of SIA's approvals. `trusted` are the accounts whose issues SIA takes, in
    lower case; None: everybody's."""
    github = _object(config.get("github"))
    state = os.path.join(home, "kernel/state")
    projects = _projects(config)
    registered = sorted(name for name, _ in projects)
    others = github["trusted_authors"] if isinstance(github.get("trusted_authors"), list) else []

    def queue(name, of, at, folder, records, *, here):
        repo = _repo(at) if on_github and not here else None
        trusted = [str(a).lower() for a in [repo.split("/")[0], *others]] if repo else None
        return {"name": name, "projects": of, "registered": registered, "repo": repo, "file": os.path.join(folder, "local-queue.json") if here else None, "records": records, "trusted": trusted}

    local, on_github = github.get("kind") == "local", github.get("kind") == "gh"
    own = [(name, p) for name, p in projects if p.get("queue") == "own" or (on_github and is_here(p.get("repo")))]
    shared = [name for name in registered if name not in {o for o, _ in own}]
    queues = []
    for name, p in own:
        folder = os.path.join(state, "projects", name)
        queues.append(queue(name, [name], p.get("repo"), folder, os.path.join(folder, "queue", (_repo(p.get("repo")) or "").lower()), here=local or is_here(p.get("repo"))))
    return [*queues, queue("sia", [*shared, "sia"], github.get("repo"), state, state, here=local)]


def read_home(folder, beside=None):
    """Never raises: a home that cannot be read has an `error`, no projects, no places and no goal repository. Only the command line passes
    `beside`, so that nothing else, a test above all, finds a real SIA by where this folder happens to be."""
    file = os.path.join(folder, "kernel/config.json")
    config, error = {}, None
    try:
        said = read_file(file)
        if isinstance(said, dict):
            config = said
        else:
            error = f"{file} is not an object"
    except FileNotFoundError:
        error = f"{folder} is not a SIA home: it has no kernel/config.json"
    except (ValueError, RecursionError):
        error = f"{file} is not valid JSON"
    except OSError as e:
        error = f"{file} cannot be read: {e.strerror}"
    return {
        "dir": folder,
        "error": error,
        "sia": _find_sia(folder, beside),
        "local": _object(config.get("github")).get("kind") == "local",
        "about": {name: _about(p) for name, p in _projects(config)},  # the projects, by name
        "places": _places(config),
        "queues": _queues(folder, config),
        "goalRepo": _repo(_object(config.get("picking")).get("goal_repo")),
    }


def setup_needed(home, sia):
    """Why no `sia` command can run yet, with what to type instead: { text, command }; None when one can."""
    if sia:
        return None
    again = f"python3 server/main.py --home {shell_word(home['dir'])}"
    if home["error"]:
        return {"text": f"{home['error']}. Stop the console with Ctrl+C and name your home again:", "command": again}
    return {"text": "This home does not say where SIA's own program is, so the console cannot read the inbox, file an Order or stop SIA. Stop the console with Ctrl+C and name the folder you cloned SIA into:", "command": f"{again} --sia ~/sia"}
