"""Restart the installed Windows launcher only after its previous instance exits."""
import ctypes
import os
from pathlib import Path
import subprocess
import time


def schedule(home):
    # Use the stable runtime, not the version being replaced. No shell or
    # commands, filenames or arguments supplied by the web UI.
    subprocess.Popen(
        [str(home / "runtime/pythonw.exe"), str(Path(__file__).resolve())],
        cwd=home, creationflags=subprocess.CREATE_NO_WINDOW, close_fds=True,
    )


def relaunch():
    from ctypes import wintypes

    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    kernel.OpenMutexW.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.LPCWSTR]
    kernel.OpenMutexW.restype = wintypes.HANDLE
    kernel.CloseHandle.argtypes = [wintypes.HANDLE]
    root = Path(os.environ["NEXTUP_HOME"])
    deadline = time.monotonic() + 65
    while time.monotonic() < deadline:
        handle = kernel.OpenMutexW(0x00100000, False, r"Local\NextUpApp")
        if not handle:
            if ctypes.get_last_error() == 2:  # ERROR_FILE_NOT_FOUND
                subprocess.Popen([str(root / "NextUp.exe")], cwd=root, close_fds=True)
            return
        kernel.CloseHandle(handle)
        time.sleep(.25)


if __name__ == "__main__":
    relaunch()
