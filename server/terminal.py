"""What the server says in the terminal it was started in. It can outlive that terminal: nobody reads its words then, and nothing else may fail
because of that."""
import sys
import traceback


def tell(line, out):
    try:
        print(line, file=out, flush=True)
    except OSError:
        pass


def log_fault():
    """Where this program failed, for a bug report. What the fault says can hold words of the home, so it is left out."""
    kind, _, trace = sys.exc_info()
    places = "".join(f"\n  {frame.filename}:{frame.lineno} {frame.name}" for frame in traceback.extract_tb(trace))
    tell(f"{kind.__name__} in the page's server{places}", sys.stderr)
