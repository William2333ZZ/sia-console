"""SIA's inbox, read from `sia inbox --json` and checked once, here. The printed inbox is never taken apart: in it, what an agent wrote in a
question can look like another item."""
import re

from server.commands import OLD_SIA
from server.shape import Maybe, digest_of, fits, list_of, number, one_of, read_json, text, text_or_null, texts, yes_or_no
from server.sia import SiaFailed
from server.source import Unread

REFUSED_BY_OLD_SIA = re.compile(r"unrecognized arguments: --json$")
CANNOT_READ = "sia inbox --json answered with something this console cannot read. Update the console."


class OldSia(Unread):
    """It is from before `inbox --json`. Nothing of its inbox can be answered from the page."""


def _some(shape):
    each = list_of(shape)
    return lambda v: each(v) and len(v) > 0


PIECES = _some({"how": one_of("stays", "out", "in"), "text": lambda v: text(v) and "\r" not in v and "\n" not in v})


def _is_line(v):
    """One line of an Order, by the words in it that stay, go out or come in. One that may fold has only words that stay, and only an empty line
    has an empty piece."""
    if not fits(v, {"far": yes_or_no, "pieces": PIECES}):
        return False
    pieces = v["pieces"]
    return (not v["far"] or all(p["how"] == "stays" for p in pieces)) and (len(pieces) == 1 or all(p["text"] for p in pieces))


def _is_compared(v):
    """What a request changes in an approved Order: SIA's comparison with the text that was approved, and with the one that stands there now when
    that is another one. Without lines it says why."""
    return fits(v, {"of": one_of("approved", "now"), "says": texts, "lines": list_of(_is_line)}) and len(v["says"]) + len(v["lines"]) > 0


CHANGE = _some(_is_compared)
INBOX = {
    "items": list_of({"number": number, "kind": text, "run": text_or_null, "order": text_or_null, "about": text, "text": text, "triage": text, "approval": Maybe(text_or_null), "damaged": Maybe(yes_or_no), "change": Maybe(lambda v: v is None or CHANGE(v))}),
    "handed_up": list_of({"number": number, "at": text, "by": text, "text": text, "order": Maybe(text_or_null), "why": Maybe(text)}),
}
ADVICE = {"item": lambda n: n is None or number(n), "order": text_or_null, "answer": one_of("yes", "no"), "why": lambda t: text(t) and t.strip() != "", "alone": text, "at": text}


def _is_advice(v):
    """An advice is a hint. One that is not understood, or gives no reason, counts as none, and what waits for the person is told all the same."""
    return fits(v, ADVICE) and (v["item"] is not None or v["order"] is not None)


def _item(it):
    return {
        "n": it["number"], "kind": it["kind"], "approval": it.get("approval"), "run": it["run"], "order": it["order"], "about": it["about"], "text": it["text"],
        "change": it.get("change"), "triage": it["triage"], "marked": it.get("marked") is True, "damaged": it.get("damaged", it["number"] == 0), "digest": digest_of(it),
    }


def read_inbox(sia):
    """What waits, newest first: { items: [{ n, kind, approval, run, order, about, text, change, triage, marked, damaged, digest }], handedUp, advice }.
    `approval` is what an approval is for, in SIA's own word: "order", "follow_up" and others; None for a question, and from a SIA that does not
    say it. `change` is what a request to change an Order does to its text, as _is_compared() has it; None for the others, and from a SIA that does
    not say it. `damaged` is a record that SIA could not read. It comes before the others, because SIA may take no answer until it is repaired. A SIA
    that does not say so of its items gives one of them away by the number 0. `handedUp` is as SIA gives it: `order` names the issue that SIA left to
    the person, with `why`, and an older SIA has neither. `advice` is what SIA would answer: [{ item, order, answer, why, alone,
    at }], as SIA gives it, without what _is_advice() leaves out, and [] from a SIA that gives none. It is in no digest, so a click still counts when
    SIA changes its mind.
    Raises Unread when SIA fails or answers with something else, and OldSia."""
    try:
        printed = sia.run("inbox", "--json")
    except SiaFailed as e:
        if REFUSED_BY_OLD_SIA.search(str(e)):
            raise OldSia(OLD_SIA) from None
        raise
    try:
        inbox = read_json(printed)
    except (ValueError, RecursionError):
        inbox = None
    if not fits(inbox, INBOX):
        raise Unread(CANNOT_READ)
    advice = inbox.get("advice")
    return {
        "items": sorted(map(_item, inbox["items"]), key=lambda it: (not it["damaged"], -it["n"])),
        "handedUp": inbox["handed_up"],
        "advice": [a for a in advice if _is_advice(a)] if isinstance(advice, list) else [],
    }


def click_problem(inbox, n, digest):
    """Why a click on item `n` cannot count, or None when the item still is what the page showed."""
    item = next((it for it in inbox["items"] if it["n"] == n), None)
    if item is None:
        return f"Item {n} no longer waits for you. Nothing was sent."
    if item["damaged"]:
        return "SIA could not read this item, so it takes no answer. Nothing was sent."
    return None if item["digest"] == digest else f"Item {n} is not what this page showed. Nothing was sent; read it again."
