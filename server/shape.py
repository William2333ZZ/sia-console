"""JSON as the server reads and writes it, and what a program's answer has to look like before anything trusts it."""
import hashlib
import json
import math
import re
from dataclasses import dataclass
from datetime import datetime
from typing import Callable

HALF = re.compile("[\ud800-\udfff]")


def _no_number(name):
    raise ValueError(f"{name} is no number in JSON")


def _number(digits):
    n = float(digits)
    return n if math.isfinite(n) else None


def read_json(text):
    """The value in this text. ValueError when it is no JSON; Python alone would take NaN, which no page can read. A number that is too large for
    any program, such as 1e999, is JSON, and is None here."""
    return json.loads(text, parse_constant=_no_number, parse_float=_number)


def as_json(value):
    """The value as JSON, in bytes. Half a character, which JSON can hold and UTF-8 cannot, stays as it is written there."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8", "backslashreplace")


def whole(words):
    """The text with the sign for a broken character (U+FFFD) in the place of each half one, such as half an emoji. JSON can hold a half, and what
    a program or a file gets cannot."""
    return HALF.sub("\ufffd", words)


def digest_of(shown):
    """Stands for what the page showed: everything SIA says about one item, or an Order's [title, text]. A click carries it back, so
    that it counts only for that."""
    return hashlib.sha256(as_json(shown)).hexdigest()


# Each of these is true or false of a value
def text(v):
    return isinstance(v, str)


def text_or_null(v):
    return v is None or text(v)


def is_real(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def number(v):
    return isinstance(v, int) and not isinstance(v, bool) and 0 <= v < 2**53


def yes_or_no(v):
    return isinstance(v, bool)


def one_of(*all_of_them):
    return lambda v: any(v is x or (text(v) and v == x) for x in all_of_them)


def list_of(shape):
    """A list in which each entry is so: a shape as fits() takes it, or one of these functions."""
    return lambda v: isinstance(v, list) and all(shape(x) if callable(shape) else fits(x, shape) for x in v)


texts = list_of(text)


@dataclass(frozen=True)
class Maybe:
    """What may be left out, and is so when it is there."""

    so: Callable

    def __call__(self, v):
        return self.so(v)


def fits(v, shape):
    """Whether an object has all of this: { key: what is true of it }. It may have more."""
    return isinstance(v, dict) and all(so(v[key]) if key in v else isinstance(so, Maybe) for key, so in shape.items())


ISO = re.compile(r"(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d)(:\d\d)?(?:\.(\d+))?(Z|[+-]\d\d:\d\d)?)?", re.ASCII)


def seconds_of(v):
    """The time in an ISO text; None when it is none."""
    parts = ISO.fullmatch(v) if text(v) else None
    if not parts:
        return None
    day, minute, second, fraction, zone = parts.groups()
    try:
        return datetime.fromisoformat(f"{day}T{minute or '00:00'}{second or ':00'}.{(fraction or '')[:6]:0<6}{'+00:00' if zone == 'Z' else zone or ''}").timestamp()
    except (ValueError, OverflowError, OSError):
        return None
