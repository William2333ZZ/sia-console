"""The settings file, config.json in ~/.sia-console: optional, one for all homes, and checked in full at every start."""
import math
import os
import re

from server.commands import is_repo
from server.files import read_file
from server.shape import is_real, number, text

DEFAULTS = {"siaHome": None, "siaBin": None, "goalRepo": None, "orderRepos": None, "liveJson": None, "readDirs": [], "exportArgs": [], "port": None, "model": None, "proxy": None, "exportSeconds": 5}
# What is true of one home only. These count for the home that siaHome names, and for no other
ABOUT_ITS_HOME = ["siaBin", "goalRepo", "orderRepos", "liveJson", "readDirs", "exportArgs"]


class NotStarted(Exception):
    """Why the server does not start, in words for the terminal."""


def settings_file(folder):
    return os.path.join(folder, "config.json")


def is_port(v):
    return number(v) and v <= 65535


def _path(v):
    return text(v) and v.startswith("/")


def _all(of, v):
    return isinstance(v, list) and all(of(x) for x in v)


def _like(pattern, v):
    return text(v) and re.fullmatch(pattern, v, re.ASCII) is not None


RULES = [  # (key, what is true of it when it is said, what to say when it is not)
    ("port", is_port, "port must be an integer from 0 to 65535"),
    ("goalRepo", is_repo, "goalRepo must be owner/name"),
    ("orderRepos", lambda v: _all(is_repo, v), "orderRepos must be a list of owner/name"),
    ("liveJson", _path, "liveJson must be an absolute path"),
    ("model", lambda v: _like(r"[\w.\[\]-]+", v), "model is malformed"),
    ("proxy", lambda v: _like(r"https?://[\w.-]+:\d+/?", v), "proxy must be http://host:port"),
    ("readDirs", lambda v: _all(_path, v), "readDirs must be a list of absolute paths"),
    ("siaHome", _path, "siaHome must be an absolute path"),
    ("siaBin", _path, "siaBin must be an absolute path"),
    ("exportSeconds", lambda v: is_real(v) and math.isfinite(v) and v >= 0, "exportSeconds must be a number, 0 or more (0 = no export)"),
    ("exportArgs", lambda v: _all(lambda a: text(a) and "\0" not in a, v), "exportArgs must be a list of strings"),
    ("exportArgs", lambda v: not isinstance(v, list) or "--watch" not in v, "exportArgs must not have --watch (the interval is exportSeconds)"),
]


def read_settings(folder):
    """What the file in this folder says, or {} without one. Raises on anything it does not understand."""
    file = settings_file(folder)
    if not os.path.exists(file):
        return {}
    try:
        said = read_file(file)
    except (ValueError, RecursionError) as e:
        raise NotStarted(f"{file} is not valid JSON: {e}") from None
    if not isinstance(said, dict):
        raise NotStarted(f"{file} must be an object")
    unknown = [k for k in said if k not in DEFAULTS]
    problems = [f"unknown settings: {', '.join(unknown)}"] if unknown else []
    problems += [why for key, right, why in RULES if key in said and not right(said[key]) and not (said[key] is None and DEFAULTS[key] is None)]
    if problems:
        raise NotStarted(f"{file} has problems: {'; '.join(problems)}")
    return said


def settings_for(said, is_its_home):
    """The settings with their defaults for one home, and what the file says about another home, by key."""
    left = [] if is_its_home else [k for k in ABOUT_ITS_HOME if k in said]
    return {**DEFAULTS, **{k: v for k, v in said.items() if k not in left}}, left
