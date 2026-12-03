"""Manage one background app per clone without signalling arbitrary processes."""

from __future__ import annotations

import importlib.util
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Callable
from contextlib import contextmanager
from pathlib import Path
from typing import Protocol
from uuid import uuid4


class LifecycleError(RuntimeError):
    pass


class Server(Protocol):
    started: bool
    should_exit: bool

    def run(self) -> None: ...


def open_browser(url: str, log_file: Path) -> bool:
    """Request a browser without letting its descendants inherit the terminal."""
    try:
        log_file.parent.mkdir(parents=True, exist_ok=True)
        flags = (
            (subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
            if os.name == "nt"
            else 0
        )
        with log_file.open("ab") as log:
            child = subprocess.Popen(
                [
                    sys.executable,
                    "-c",
                    (
                        "import sys, webbrowser; "
                        "sys.exit(0 if webbrowser.open(sys.argv[1]) else 1)"
                    ),
                    url,
                ],
                stdin=subprocess.DEVNULL,
                stdout=log,
                stderr=subprocess.STDOUT,
                creationflags=flags,
                start_new_session=os.name != "nt",
            )
        try:
            return child.wait(timeout=5) == 0
        except subprocess.TimeoutExpired:
            # Some browser controllers wait until their window closes.
            threading.Thread(target=child.wait, daemon=True).start()
            return True
    except OSError:
        return False


def _write(path: Path, value: dict):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value), encoding="utf-8")
    temporary.chmod(0o600)
    for attempt in range(5):
        try:
            temporary.replace(path)
            return
        except PermissionError:
            if attempt == 4:
                raise
            time.sleep(0.02)


def _alive(pid: int) -> bool:
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.GetExitCodeProcess.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(wintypes.DWORD),
        ]
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        handle = kernel.OpenProcess(0x1000, False, pid)
        if not handle:
            return ctypes.get_last_error() == 5
        try:
            code = wintypes.DWORD()
            return (
                bool(kernel.GetExitCodeProcess(handle, ctypes.byref(code)))
                and code.value == 259
            )
        finally:
            kernel.CloseHandle(handle)
    try:
        os.kill(pid, 0)
        return True
    except ProcessLookupError:
        return False
    except PermissionError:
        return True


@contextmanager
def _command_lock(directory: Path):
    directory.mkdir(parents=True, exist_ok=True)
    with (directory / "command.lock").open("a+b") as stream:
        stream.seek(0, 2)
        if stream.tell() == 0:
            stream.write(b"0")
            stream.flush()
        stream.seek(0)
        try:
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(stream.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl

                fcntl.flock(stream.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            raise LifecycleError(
                "Another app command is in progress. Try again after it finishes."
            ) from exc
        try:
            yield
        finally:
            stream.seek(0)
            if os.name == "nt":
                import msvcrt

                msvcrt.locking(stream.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl

                fcntl.flock(stream.fileno(), fcntl.LOCK_UN)


def run_managed(server: Server, runtime: Path, instance: str):
    """Run Uvicorn with file-based readiness and graceful stop requests."""
    if not re.fullmatch("[a-f0-9]{32}", instance):
        raise LifecycleError("Invalid managed instance ID.")
    directory = runtime / instance
    directory.mkdir(parents=True, exist_ok=True)
    finished = threading.Event()

    # The manager tracks the launched process. On Windows the virtual environment
    # redirector can own that PID while a separate Python process runs the server.
    owner_pid: int | None = None

    def publish(phase: str, pid: int):
        _write(
            directory / "heartbeat.json",
            {
                "instance": instance,
                "pid": pid,
                "phase": phase,
                "updated": time.time(),
            },
        )

    def monitor():
        nonlocal owner_pid
        last = 0.0
        created = time.monotonic()
        while not finished.wait(0.1):
            try:
                state = json.loads((runtime / "state.json").read_text(encoding="utf-8"))
                pid = state.get("pid")
                if (
                    state.get("instance") != instance
                    or type(pid) is not int
                    or (owner_pid is not None and owner_pid != pid)
                ):
                    server.should_exit = True
                    return
                owner_pid = pid
                if (directory / "stop").exists():
                    server.should_exit = True
                    return
                if time.monotonic() - last >= 1:
                    publish("running" if server.started else "starting", pid)
                    last = time.monotonic()
            except (OSError, ValueError):
                # Permit the parent to publish ownership after spawning the child.
                if owner_pid is not None or time.monotonic() - created > 5:
                    server.should_exit = True
                    return

    worker = threading.Thread(target=monitor, daemon=True)
    worker.start()
    try:
        server.run()
    finally:
        finished.set()
        worker.join(timeout=2)
        if owner_pid is not None and directory.exists():
            publish("stopped", owner_pid)


class Application:
    def __init__(
        self,
        root: Path,
        runtime: Path | None = None,
        timeout: float = 30,
        browser_opener: Callable[[str, Path], bool] = open_browser,
    ):
        self.root = root.resolve()
        self.runtime = (runtime or self.root / "var/app").resolve()
        self.state_file = self.runtime / "state.json"
        self.log_file = self.runtime / "server.log"
        self.timeout = timeout
        self.browser_opener = browser_opener

    def _open_browser(self, status: dict):
        log_file = self.runtime / "browser.log"
        status["browser_log"] = str(log_file)
        try:
            status["browser_requested"] = self.browser_opener(
                str(status["url"]), log_file
            )
        except OSError:
            status["browser_requested"] = False
        return status

    def _read(self):
        if not self.state_file.exists():
            return None
        try:
            if self.state_file.stat().st_size > 8192:
                raise ValueError()
            state = json.loads(self.state_file.read_text(encoding="utf-8"))
            if not (
                isinstance(state, dict)
                and state.get("root") == str(self.root)
                and re.fullmatch("[a-f0-9]{32}", str(state.get("instance", "")))
                and type(state.get("pid")) is int
                and 0 < state["pid"] <= 2**31 - 1
                and type(state.get("port")) is int
                and 1 <= state["port"] <= 65535
            ):
                raise ValueError()
            return state
        except (OSError, ValueError) as exc:
            raise LifecycleError(
                f"Cannot read valid app state: {self.state_file}"
            ) from exc

    def _heartbeat(self, state: dict):
        try:
            value = json.loads(
                (self.runtime / state["instance"] / "heartbeat.json").read_text(
                    encoding="utf-8"
                )
            )
            if (
                value.get("instance") == state["instance"]
                and value.get("pid") == state["pid"]
            ):
                return value
        except (OSError, ValueError, AttributeError):
            pass
        return {}

    def _status(self):
        state = self._read()
        result = {
            "state": "stopped",
            "url": None,
            "pid": None,
            "log": str(self.log_file),
        }
        if state:
            heartbeat = self._heartbeat(state)
            phase = heartbeat.get("phase")
            if _alive(state["pid"]) and phase != "stopped":
                fresh = (
                    isinstance(heartbeat.get("updated"), (int, float))
                    and 0 <= time.time() - heartbeat["updated"] < 5
                )
                result.update(
                    state="running" if fresh and phase == "running" else "unresponsive",
                    url=f"http://127.0.0.1:{state['port']}/",
                    pid=state["pid"],
                )
        return result

    def status(self):
        with _command_lock(self.runtime):
            return self._status()

    def _clean(self, state: dict):
        if (current := self._read()) and current["instance"] == state["instance"]:
            self.state_file.unlink(missing_ok=True)
        directory = self.runtime / state["instance"]
        if directory.is_dir() and not directory.is_symlink():
            shutil.rmtree(directory)

    def _stop(self):
        state = self._read()
        if not state:
            return self._status()
        if self._status()["state"] == "stopped":
            self._clean(state)
            return self._status()
        directory = self.runtime / state["instance"]
        directory.mkdir(parents=True, exist_ok=True)
        (directory / "stop").touch()
        deadline = time.monotonic() + min(self.timeout, 15)
        while time.monotonic() < deadline:
            if self._heartbeat(state).get("phase") == "stopped" or not _alive(
                state["pid"]
            ):
                self._clean(state)
                return self._status()
            time.sleep(0.1)
        raise LifecycleError(
            f"App shutdown timed out. No unrelated process was signalled. See {self.log_file}"
        )

    def stop(self):
        with _command_lock(self.runtime):
            return self._stop()

    def _start(self, port: int | None, browser: bool):
        state = self._read()
        status = self._status()
        if status["state"] == "running":
            if port is not None and state and port != state["port"]:
                raise LifecycleError(
                    "The app is already running on another port. Use restart --port."
                )
            if browser:
                return self._open_browser(status)
            return status
        if status["state"] == "unresponsive":
            raise LifecycleError(
                f"The managed app is unresponsive. Run stop before start. See {self.log_file}"
            )
        if state:
            self._clean(state)
        selected = port if port is not None else 8765
        if type(selected) is not int or not 1 <= selected <= 65535:
            raise LifecycleError("Choose a port between 1 and 65535.")
        with socket.socket() as client:
            client.settimeout(0.5)
            if client.connect_ex(("127.0.0.1", selected)) == 0:
                raise LifecycleError(
                    f"Port {selected} is already in use. Stop its server or use start --port."
                )
        if not (self.root / "web/dist/local/index.html").is_file():
            raise LifecycleError(
                "Build the local app: npm run build:local --prefix web"
            )
        if importlib.util.find_spec("torch") is None:
            raise LifecycleError(
                "Run scripts/setup.py with uv before starting the app."
            )
        instance = uuid4().hex
        directory = self.runtime / instance
        directory.mkdir(mode=0o700)
        command = [
            sys.executable,
            str(self.root / "scripts/start.py"),
            "--port",
            str(selected),
            "--no-browser",
            "--managed-id",
            instance,
            "--runtime-dir",
            str(self.runtime),
        ]
        flags = (
            (subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
            if os.name == "nt"
            else 0
        )
        child: subprocess.Popen | None = None
        try:
            with self.log_file.open("ab") as log:
                child = subprocess.Popen(
                    command,
                    cwd=self.root,
                    stdin=subprocess.DEVNULL,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                    creationflags=flags,
                    start_new_session=os.name != "nt",
                )
            state = {
                "root": str(self.root),
                "instance": instance,
                "pid": child.pid,
                "port": selected,
            }
            _write(self.state_file, state)
            deadline = time.monotonic() + self.timeout
            while time.monotonic() < deadline:
                if child.poll() is not None:
                    raise LifecycleError(f"App startup failed. Read {self.log_file}")
                if self._status()["state"] == "running":
                    if browser:
                        return self._open_browser(self._status())
                    return self._status()
                time.sleep(0.1)
            raise LifecycleError(f"App startup timed out. Read {self.log_file}")
        except BaseException:
            if child is not None:
                if child.poll() is None:
                    child.terminate()
                    try:
                        child.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        child.kill()
                        child.wait(timeout=5)
                self.state_file.unlink(missing_ok=True)
            shutil.rmtree(directory, ignore_errors=True)
            raise

    def start(self, port: int | None = None, browser: bool = True):
        with _command_lock(self.runtime):
            return self._start(port, browser)

    def restart(self, port: int | None = None, browser: bool = True):
        with _command_lock(self.runtime):
            previous = self._read()
            self._stop()
            return self._start(
                port if port is not None else previous["port"] if previous else None,
                browser,
            )

    def open(self):
        with _command_lock(self.runtime):
            status = self._status()
            if status["state"] != "running":
                raise LifecycleError("The app is not running. Run start first.")
            return self._open_browser(status)
