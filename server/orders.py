"""The person's moves on an Order, and what SIA's program for this home knows of them. The commands themselves are built in commands.py."""
import re
import time

from server.issues import order_name
from server.source import Source, Unread

MAY_APPROVE = False  # The owner has not said yes to it yet, so an approval is typed in a terminal
KNOWS = ("drop", "hold", "back", "first")
AGAIN = 10
NO_APPROVAL = "This page does not approve Orders. Nothing was sent."
TOO_OLD = "This SIA is too old for that. Nothing was sent. Switch the home to a newer Kernel first."


class Orders:
    def __init__(self, issues, may_approve, *, now=time.time):
        self._issues, self._may_approve, self._clock = issues, may_approve, now
        self._asked = None, None  # which Kernel, and what it knows

    def able(self, sia):
        """Whether SIA's program knows the moves on an Order, the pause and a note with an approval, which came to it together. It is asked once, and
        again when another Kernel answers for this home, or after a moment when it could not say."""
        def ask():
            told = sia.run("order", "--help")
            return all(re.search(rf"\b{word}\b", told) for word in KNOWS)

        kernel, (asked, source) = sia.kernel(), self._asked
        if asked != kernel:
            source = Source(ask, AGAIN, now=self._clock)
            self._asked = kernel, source
        if source.heard.value is None:
            source.look()
        return source.wait().value is True

    def problem(self, action, body, sia, queues):
        """Why a move on an Order cannot count, or None."""
        if action == "approve" and not self._may_approve:
            return NO_APPROVAL
        always = body.get("paused") is False or (action == "approve" and not body.get("note"))
        if not always and not self.able(sia):
            return TOO_OLD
        if action == "pause":
            return None
        order = body["order"]
        n = int(order.split("#")[1])
        queue = next((q for q in queues if order_name(q, n) == order), None)
        if queue is None:
            return f"This home has no queue for {order}. Nothing was sent."
        try:
            shown = self._issues.digest_now(queue, n)
        except Exception as e:
            # The text matters to what is begun. What only stops work must not wait for GitHub
            why = str(e) if isinstance(e, Unread) else "the answer is not what it should be"
            return None if action in ("drop", "hold") else f"{order} could not be read again: {why}. Nothing was sent."
        if shown is None:
            return f"{order} is not there any more. Nothing was sent."
        return None if shown == body.get("digest") else f"{order} is not what this page showed. Nothing was sent; read it again."
