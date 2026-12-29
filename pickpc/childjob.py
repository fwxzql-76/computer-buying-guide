"""Own the optional Windows model subprocess even when a console is closed abruptly.

References for the native structures and lifetime flag:
https://learn.microsoft.com/windows/win32/procthread/job-objects
https://learn.microsoft.com/windows/win32/api/winnt/ns-winnt-jobobject_extended_limit_information
"""

import os


class ChildJob:
    def __init__(self):
        self.handle = None

    def attach(self, process):
        if os.name != "nt" or process.poll() is not None:
            return False
        import ctypes as c
        from ctypes import wintypes as w

        class Basic(c.Structure):
            _fields_ = [
                ("time", c.c_int64),
                ("job_time", c.c_int64),
                ("flags", w.DWORD),
                ("min", c.c_size_t),
                ("max", c.c_size_t),
                ("count", w.DWORD),
                ("affinity", c.c_size_t),
                ("priority", w.DWORD),
                ("scheduling", w.DWORD),
            ]

        class Extended(c.Structure):
            _fields_ = [
                ("basic", Basic),
                ("io", c.c_uint64 * 6),
                ("memory", c.c_size_t * 4),
            ]

        self.close()
        kernel = c.WinDLL("kernel32", use_last_error=True)
        kernel.CreateJobObjectW.argtypes = [c.c_void_p, w.LPCWSTR]
        kernel.CreateJobObjectW.restype = w.HANDLE
        kernel.SetInformationJobObject.argtypes = [
            w.HANDLE,
            c.c_int,
            c.c_void_p,
            w.DWORD,
        ]
        kernel.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
        kernel.CloseHandle.argtypes = [w.HANDLE]
        handle = kernel.CreateJobObjectW(None, None)
        if not handle:
            return False
        self.release = kernel.CloseHandle
        self.handle = handle
        limits = Extended()
        limits.basic.flags = 0x2000  # JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        if not kernel.SetInformationJobObject(
            handle, 9, c.byref(limits), c.sizeof(limits)
        ) or not kernel.AssignProcessToJobObject(handle, int(process._handle)):
            self.close()
            return False
        return True

    def close(self):
        handle = self.handle
        if handle:
            self.handle = None
            self.release(handle)
