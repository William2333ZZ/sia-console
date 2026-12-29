"""How hard this computer works, as its own system counts it, with nothing but Python's library: no program is started for a look, and none takes more
than some milliseconds. Each system has a class with the same four:
  processor()    (busy, all), what all its processors did since it started, in ticks. What was busy between two looks is a share of `all` between them
  memory()       (used, size, level), in bytes. `level` is what the system itself says of it: 0 there is enough, 1 it is short, 2 it is very short
  worked(pids)   {pid: seconds} that each of these processes and all below it have worked so far. One that is over is counted with the one that started it
  disk(folder)   (free, size) of the disk that this folder is on, in bytes
this_machine() gives it, or None on a system that is not known here."""
import ctypes
import os
import sys


def _with_all_below(pids, below, one):
    """{pid: what `one` says of it and of everything `below` it}, None from `one` being a process that is over."""
    found = {}
    for pid in pids:
        own = one(pid)
        if own is None:
            continue
        total, todo, seen = own, list(below(pid)), {pid}
        while todo:
            p = todo.pop()
            if p not in seen:
                seen.add(p)
                total += one(p) or 0
                todo += below(p)
        found[pid] = total
    return found


def _fields(kind, *names):
    return [(name, kind) for name in names]


class _Any:
    """What each of them says in the same way."""

    def disk(self, folder):
        s = os.statvfs(folder)
        return s.f_bavail * s.f_frsize, s.f_blocks * s.f_frsize


class _Memory(ctypes.Structure):  # vm_statistics64, <mach/vm_statistics.h>
    _fields_ = [*_fields(ctypes.c_uint32, "free", "active", "inactive", "wired"),
                *_fields(ctypes.c_uint64, "zeroed", "reactivated", "read_in", "written_out", "faults", "copied", "looked", "hit", "purged"),
                *_fields(ctypes.c_uint32, "purgeable", "speculative"), *_fields(ctypes.c_uint64, "unpacked", "packed", "swapped_in", "swapped_out"),
                *_fields(ctypes.c_uint32, "compressor", "throttled", "external", "internal"), ("in_compressor", ctypes.c_uint64)]


class _Used(ctypes.Structure):  # rusage_info_v2, <sys/resource.h>. The `below_` ones are of processes that are over and that it has waited for
    _fields_ = [("uuid", ctypes.c_uint8 * 16), *_fields(ctypes.c_uint64, "user", "system", "woken", "interrupts", "read_in", "wired", "resident", "footprint",
                                                         "started", "ended", "below_user", "below_system", "below_woken", "below_interrupts", "below_read_in",
                                                         "below_elapsed", "read", "written")]


class _Timebase(ctypes.Structure):
    _fields_ = _fields(ctypes.c_uint32, "numer", "denom")


class Mac(_Any):
    PROCESSOR, MEMORY = 3, 4  # HOST_CPU_LOAD_INFO, HOST_VM_INFO64
    IDLE = 2  # CPU_STATE_IDLE, after user and system, before nice

    def __init__(self):
        self._system = lib = ctypes.CDLL(None)
        lib.mach_host_self.restype = ctypes.c_uint32
        for f in (lib.host_statistics, lib.host_statistics64):
            f.argtypes = [ctypes.c_uint32, ctypes.c_int, ctypes.c_void_p, ctypes.c_void_p]
        lib.proc_listchildpids.argtypes = [ctypes.c_int, ctypes.c_void_p, ctypes.c_int]
        lib.proc_pid_rusage.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_void_p]
        lib.sysctlbyname.argtypes = [ctypes.c_char_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t]
        self._host, base = lib.mach_host_self(), _Timebase()
        lib.mach_timebase_info(ctypes.byref(base))
        self._second = 1e9 * base.denom / base.numer  # what these counters show for one second

    def _ask(self, f, what, into):
        count = ctypes.c_uint32(ctypes.sizeof(into) // 4)
        if f(self._host, what, ctypes.byref(into), ctypes.byref(count)) != 0:
            raise OSError("this Mac did not say how hard it works")
        return into

    def processor(self):
        ticks = list(self._ask(self._system.host_statistics, self.PROCESSOR, (ctypes.c_uint32 * 4)()))
        return sum(ticks) - ticks[self.IDLE], sum(ticks)

    def memory(self):
        m, page = self._ask(self._system.host_statistics64, self.MEMORY, _Memory()), os.sysconf("SC_PAGE_SIZE")
        # As Activity Monitor adds it up: what programs hold, what cannot be moved, and what is packed
        used = m.internal - m.purgeable + m.wired + m.compressor
        level, size = ctypes.c_int(), ctypes.c_size_t(ctypes.sizeof(ctypes.c_int))
        self._system.sysctlbyname(b"kern.memorystatus_vm_pressure_level", ctypes.byref(level), ctypes.byref(size), None, 0)
        return used * page, os.sysconf("SC_PHYS_PAGES") * page, {2: 1, 4: 2}.get(level.value, 0)  # a warning, and critical

    def worked(self, pids):
        return _with_all_below(pids, self._below, self._one)

    def _below(self, pid, room=64):
        found = (ctypes.c_int * room)()
        n = self._system.proc_listchildpids(pid, found, ctypes.sizeof(found))
        return list(found[:max(n, 0)]) if n < room else self._below(pid, 4 * room)

    def _one(self, pid):
        used = _Used()
        if self._system.proc_pid_rusage(pid, 2, ctypes.byref(used)) != 0:
            return None
        return (used.user + used.system + used.below_user + used.below_system) / self._second


class Linux(_Any):
    IDLE = (3, 4)  # idle and waiting for a disk, in the first line of /proc/stat

    def __init__(self, proc="/proc"):
        self._proc, self._second = proc, os.sysconf("SC_CLK_TCK")

    def _read(self, *name):
        with open(os.path.join(self._proc, *name), encoding="utf-8", errors="replace") as f:
            return f.read()

    def processor(self):
        ticks = [int(x) for x in self._read("stat").split("\n", 1)[0].split()[1:9]]  # what a guest does is in `user` already
        return sum(ticks) - sum(ticks[i] for i in self.IDLE), sum(ticks)

    def memory(self):
        said = {line.split(":")[0]: int(line.split()[1]) * 1024 for line in self._read("meminfo").splitlines() if line.endswith(" kB")}
        size, free = said["MemTotal"], said["MemAvailable"]
        return size - free, size, (free < size / 10) + (free < size / 20)

    def worked(self, pids):
        if not pids:
            return {}
        spent, below = {}, {}
        for pid in filter(str.isdigit, os.listdir(self._proc)):
            try:
                # The name of a program stands in brackets and can hold anything, so the rest begins after the last one
                rest = self._read(pid, "stat").rpartition(")")[2].split()
            except OSError:
                continue  # it is over by now
            spent[int(pid)] = sum(map(int, rest[11:15])) / self._second  # its own time, and that of what is over below it
            below.setdefault(int(rest[1]), []).append(int(pid))
        return _with_all_below(pids, lambda pid: below.get(pid, []), spent.get)


def this_machine(platform=sys.platform):
    return Mac() if platform == "darwin" else Linux() if platform.startswith("linux") else None
