"""The chat with SIA's leader: what it wrote as text and cards, the steps of a card, and the file that keeps it all. One JSON file, replaced
as a whole and readable only by the owner.

The leader proposes an issue as a fenced block in its reply:
  ```sia-proposal
  {"kind": "order", "repo": "owner/name", "title": "…", "body": "…"}
  ```
The server turns each block into a card; nothing is filed until the owner clicks. src/chat.js hides the block while it is being written."""
import json
import os
import re
import time
import uuid
from datetime import datetime

from server.commands import ORDER_BODY_MAX, TITLE_MAX
from server.files import UNREADABLE, private_folder, read_file, write_private
from server.shape import read_json, text, text_or_null

# Which kind of card goes to the goal repository, which to a place for Orders, and with which labels. The leader does not choose them
KINDS = {"note": ("goal", ["from-owner"]), "goal": ("goal", ["from-owner"]), "order": ("order", [])}
BLOCK = re.compile(r"^```sia-proposal[ \t]*\n(.*?)\n```[ \t]*$", re.M | re.S)
OPEN_BLOCK = re.compile(r"(?:^|\n)```sia-proposal")


def local_iso(seconds=None):
    """ISO 8601 with the computer's own offset, so the page shows the owner's clock time."""
    return datetime.fromtimestamp(time.time() if seconds is None else seconds).astimezone().isoformat(timespec="seconds")


def new_id(kind):
    return f"{kind}-{uuid.uuid4()}"


def _trimmed(v):
    return v.strip() if text(v) else ""


def _as_word(v):
    """What the leader wrote where a word belongs, so the card can show it."""
    return v if text(v) else "" if v is None else json.dumps(v, ensure_ascii=False)


def kept_here(project, places):
    """Why nothing of a wish for this project may go to GitHub; None when it may. It stays on this computer when the project keeps its issues here, and
    when nobody can tell: the wish names none and there is such a project, or it names one that is no place any more."""
    its = [p["where"] for p in places if not project or p["id"] == project]
    if None not in its and (its or not project):
        return None
    if project or not any(its):
        return "it would become an issue on GitHub, and nothing about a project on this computer goes there"
    return "it would become an issue on GitHub, and what you wrote can be about a project on this computer. Choose the project that it is for, and let SIA write it again"


def _check_card(raw, goal_repo, places, stays):
    try:
        card = read_json(raw)
    except (ValueError, RecursionError):
        return {"status": "invalid", "reason": "the card is not valid JSON"}
    if not isinstance(card, dict):
        return {"status": "invalid", "reason": "the card is not an object"}
    seen = {"kind": _as_word(card.get("kind")), "title": _trimmed(card.get("title")), "body": _trimmed(card.get("body"))}
    title, body = seen["title"], seen["body"]

    def bad(reason):
        return {**seen, "status": "invalid", "reason": reason}

    if seen["kind"] not in KINDS:
        return bad(f"unknown card kind: {seen['kind'] or '(empty)'}")
    if not title:
        return bad("no title")
    if "\r" in title or "\n" in title:
        return bad("the title has a line break")
    if len(title) > TITLE_MAX:
        return bad(f"the title is longer than {TITLE_MAX} characters")
    if not body:
        return bad("no body")
    if len(body) > ORDER_BODY_MAX:
        return bad(f"the body is longer than {ORDER_BODY_MAX} characters")
    target, labels = KINDS[seen["kind"]]
    if target == "goal" and stays:
        return bad(stays)
    if target == "goal":
        return {**seen, "status": "open", "repo": goal_repo, "where": goal_repo, "labels": [*labels]} if goal_repo else bad("this home has no goal repository")
    repo = card["repo"] if text(card.get("repo")) else ""
    place = next((p for p in places if p["id"] == repo), None)
    if place is None:
        return {**bad(f"repo {repo} is not on the allowed list (allowed: {', '.join(p['id'] for p in places)})" if repo else "an Order must name its repo"), "repo": repo}
    if stays and place["where"] is not None:
        return {**bad(stays), "repo": repo}
    return {**seen, "status": "open", "repo": repo, "where": place["where"], "labels": [*labels, *place["labels"]]}


def parse_reply(reply, goal_repo, places, stays=None):
    """A finished reply as the text shown to the owner and its cards. `stays` is why no card of it may go to GitHub (kept_here)."""
    cards = []

    def take(block):
        cards.append(_check_card(block[1], goal_repo, places, stays))
        return ""

    words = BLOCK.sub(take, reply)
    cut = OPEN_BLOCK.search(words)
    if cut:
        cards.append({"status": "invalid", "reason": "the card is unfinished"})
        words = words[: cut.start()]
    return re.sub(r"\n{3,}", "\n\n", words).strip(), cards


def card_target(card):
    """Where a card is filed: a GitHub repository, or None for the SIA home itself. Cards written before homes had a say hold only `repo`."""
    return card["where"] if "where" in card else card.get("repo")


STEPS = {"open": {"file": "filing", "discard": "discarded"}, "filing": {"filed": "filed", "failed": "open"}}


def step(card, event, **patch):
    """The card after `event`, or None when the event is not allowed in its current status."""
    to = STEPS.get(card.get("status"), {}).get(event)
    return {**{k: v for k, v in card.items() if k != "error"}, **patch, "status": to} if to else None


def empty_chat():
    """`sessionId` is Claude's session for what may go to GitHub, and `hereSessionId` the one for what stays on this computer. Each hears nothing of the
    other. `last` names the one of the two that had the last turn."""
    return {"version": 1, "sessionId": None, "hereSessionId": None, "last": None, "messages": []}


def _is_chat(v):
    return isinstance(v, dict) and isinstance(v.get("messages"), list) and "sessionId" in v and text_or_null(v["sessionId"]) and text_or_null(v.get("hereSessionId")) and all(isinstance(m, dict) and text(m.get("id")) for m in v["messages"])


def _recover(chat):
    """Repairs what a crash can leave behind: a card caught mid-filing, a message the leader never answered."""
    def card(p):
        return {**p, "status": "open", "error": "The server stopped while filing this. Look whether it was filed before you file it again."} if p.get("status") == "filing" else p

    messages = [{**m, "proposals": [card(p) for p in m["proposals"]]} if isinstance(m.get("proposals"), list) else m for m in chat["messages"]]
    if messages and messages[-1].get("role") == "owner":
        messages.append({"id": new_id("m"), "role": "leader", "at": local_iso(), "text": "", "proposals": [], "error": "The server restarted before this was answered. Send it again."})
    return {**chat, "messages": messages}


def load_chat(file):
    if not os.path.exists(file):
        return empty_chat()
    try:
        chat = read_file(file)
    except (ValueError, RecursionError):
        chat = None
    if _is_chat(chat):  # one from before has a single session, which can have heard of a project on this computer
        return _recover(chat if "hereSessionId" in chat else {**chat, "sessionId": None, "hereSessionId": None})
    os.replace(file, f"{file}.bad-{int(time.time() * 1000)}")
    return empty_chat()


def has_messages(file):
    """Whether a chat worth keeping is there. Only looks: load_chat() puts a damaged file aside."""
    try:
        chat = read_file(file)
    except UNREADABLE:
        return False
    return _is_chat(chat) and len(chat["messages"]) > 0


def save_chat(file, chat):
    private_folder(os.path.dirname(file))
    draft = f"{file}.tmp-{os.getpid()}"
    write_private(draft, json.dumps(chat, ensure_ascii=False, indent=1).encode("utf-8", "backslashreplace") + b"\n")
    os.replace(draft, file)
