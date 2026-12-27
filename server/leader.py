"""Runs one turn of the leader: `claude -p`, resumed by session id, with read-only tools and no customizations."""
import re

from server.programs import Program, last_line
from server.shape import read_json, text

SESSION_ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
READ_ONLY_TOOLS = "Read,Glob,Grep"
MB = 1024 * 1024


def leader_args(*, prompt, system, session_id, model, read_dirs):
    return [
        "-p", prompt,
        "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        "--system-prompt", system,
        "--tools", READ_ONLY_TOOLS,
        "--permission-mode", "dontAsk",
        "--permission-prompts", "none",
        "--restricted", "--safe-mode", "--strict-mcp-config", "--disable-slash-commands",
        *(["--model", model] if model else []),
        *(x for d in read_dirs for x in ("--add-dir", d)),
        *(["--resume", session_id] if session_id else []),
    ]


def _get(v, *path):
    for key in path:
        v = v.get(key) if isinstance(v, dict) else None
    return v


class _Heard:
    """What the program said so far, from its lines."""

    def __init__(self, heard):
        self._heard, self._rest = heard, ""
        self.session_id, self.texts, self.result = None, [], None

    def piece(self, piece):
        *lines, self._rest = (self._rest + piece).split("\n")
        for line in lines:
            self.line(line)

    def end(self):
        self.line(self._rest)

    def line(self, line):
        try:
            event = read_json(line)
        except (ValueError, RecursionError):
            return
        said, own = _get(event, "session_id"), not _get(event, "parent_tool_use_id")
        if text(said) and SESSION_ID.fullmatch(said):
            self.session_id = said
        kind = _get(event, "type")
        if kind == "stream_event" and own and _get(event, "event", "type") == "content_block_delta" and _get(event, "event", "delta", "type") == "text_delta":
            words = _get(event, "event", "delta", "text")
            if text(words):
                self._heard(words)
        elif kind == "assistant" and own:
            blocks = _get(event, "message", "content")
            words = "".join(b["text"] for b in blocks if _get(b, "type") == "text" and text(_get(b, "text"))) if isinstance(blocks, list) else ""
            if words:
                self.texts.append(words)
        elif kind == "result":
            self.result = event


def run_leader(args, *, cwd, env, seconds, heard):
    """What came of it once the program ended: { text, session_id, error }. `heard` gets each piece of its words when it comes. Never raises."""
    state = _Heard(heard)
    try:
        ended = Program(["claude", *args], cwd=cwd, env=env).read(seconds, 256 * MB, state.piece, grace=5)
    except OSError as e:
        return {"text": "", "session_id": None, "error": "SIA did not reply: " + ("the program that it writes with is not on this computer." if isinstance(e, FileNotFoundError) else str(e.strerror))}
    state.end()
    result = state.result
    broke, printed = _get(result, "is_error") is True, _get(result, "result")
    said = printed if text(printed) else ""
    error = None
    if ended.late:
        error = f"SIA did not finish within {round(seconds / 60) or 1} min and was stopped."
    elif ended.code != 0 or result is None or broke:
        why = (broke and said) or last_line(ended.err) or f"the program ended with code {ended.code}"
        error = f"SIA did not reply: {why[:300]}"
    return {"text": "\n\n".join(state.texts) or ("" if broke else said), "session_id": state.session_id, "error": error}
