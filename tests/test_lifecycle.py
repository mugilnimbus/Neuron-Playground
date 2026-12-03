import json
import shlex
import socket
import subprocess
import sys
import time
from pathlib import Path

import pytest

from neuron_playground.lifecycle import Application, LifecycleError, open_browser

ROOT = Path(__file__).resolve().parents[1]


def free_port():
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return listener.getsockname()[1]


def test_lifecycle_stopped_status_needs_no_server(tmp_path):
    app = Application(ROOT, tmp_path)
    assert app.status()["state"] == "stopped"
    assert app.stop()["state"] == "stopped"
    assert not (tmp_path / "state.json").exists()


def test_lifecycle_refuses_an_occupied_port(tmp_path):
    app = Application(ROOT, tmp_path)
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        listener.listen()
        with pytest.raises(LifecycleError, match="already in use"):
            app.start(listener.getsockname()[1], browser=False)
    assert not (tmp_path / "state.json").exists()


@pytest.mark.parametrize("port", [0, -1, 65536])
def test_lifecycle_refuses_invalid_ports(tmp_path, port):
    with pytest.raises(LifecycleError, match="port"):
        Application(ROOT, tmp_path).start(port, browser=False)


def test_lifecycle_refuses_invalid_state_without_signalling(tmp_path):
    (tmp_path / "state.json").write_text(json.dumps({"instance": "../other", "pid": 1}))
    with pytest.raises(LifecycleError, match="state"):
        Application(ROOT, tmp_path).stop()


def test_lifecycle_real_start_duplicate_stop_restart_and_open(tmp_path):
    # launcher.control: detached readiness, idempotence, owned shutdown and restart.
    opened = []
    app = Application(
        ROOT,
        tmp_path,
        timeout=30,
        browser_opener=lambda url, log: opened.append(url) or True,
    )
    port = free_port()
    try:
        running = app.start(port, browser=False)
        assert running["state"] == "running"
        pid = running["pid"]
        assert app.start(port, browser=False)["pid"] == pid
        assert app.status()["url"] == f"http://127.0.0.1:{port}/"
        assert app.open()["state"] == "running"
        assert opened == [f"http://127.0.0.1:{port}/"]
        with pytest.raises(LifecycleError, match="already running"):
            app.start(free_port(), browser=False)
        stopped = app.stop()
        assert stopped["state"] == "stopped"
        assert app.stop()["state"] == "stopped"
        with socket.socket() as client:
            assert client.connect_ex(("127.0.0.1", port)) != 0
        restarted = app.restart(port, browser=False)
        assert restarted["state"] == "running"
        assert restarted["pid"] != pid
        assert (tmp_path / "server.log").stat().st_size > 0
    finally:
        app.stop()
    assert not (tmp_path / "state.json").exists()
    assert not list(tmp_path.glob("*/heartbeat.json"))


def test_lifecycle_recognizes_server_behind_python_redirector(tmp_path, monkeypatch):
    # launcher.control.start.ready: the tracked child can launch the Python runner.
    popen = subprocess.Popen

    def redirect_python(command, **kwargs):
        return popen(
            [
                sys.executable,
                "-c",
                "import subprocess, sys; sys.exit(subprocess.call(sys.argv[1:]))",
                *command,
            ],
            **kwargs,
        )

    monkeypatch.setattr(subprocess, "Popen", redirect_python)
    app = Application(ROOT, tmp_path, timeout=8)
    try:
        try:
            started = app.start(free_port(), browser=False)
        except LifecycleError as exc:
            pytest.fail(
                f"{exc}\n{app.log_file.read_text(encoding='utf-8', errors='replace')}"
            )
        assert started["state"] == "running"
        assert app.status()["pid"] == started["pid"]
    finally:
        app.stop()


def test_browser_descendant_output_goes_to_log_not_terminal(
    tmp_path, monkeypatch, capfd
):
    opener = tmp_path / "fake browser.py"
    opener.write_text(
        "import subprocess, sys\n"
        "print('browser accepted ' + sys.argv[1], flush=True)\n"
        "subprocess.Popen([sys.executable, '-c', "
        "\"import time; time.sleep(0.2); print('late browser diagnostic', flush=True)\"])\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("BROWSER", shlex.join([sys.executable, str(opener), "%s"]))
    log = tmp_path / "runtime/browser.log"
    assert open_browser("http://127.0.0.1:8765/", log)
    deadline = time.monotonic() + 5
    while (
        "late browser diagnostic" not in log.read_text() and time.monotonic() < deadline
    ):
        time.sleep(0.05)
    assert "browser accepted http://127.0.0.1:8765/" in log.read_text()
    assert "late browser diagnostic" in log.read_text()
    assert capfd.readouterr() == ("", "")


@pytest.mark.parametrize("raises", [False, True])
def test_browser_failure_does_not_stop_healthy_app(tmp_path, raises):
    def unavailable(url, log):
        if raises:
            raise OSError("browser unavailable")
        return False

    app = Application(ROOT, tmp_path, browser_opener=unavailable)
    try:
        result = app.start(free_port())
        assert result["state"] == "running"
        assert result["browser_requested"] is False
        assert result["browser_log"] == str(tmp_path / "browser.log")
        assert app.status()["pid"] == result["pid"]
        assert app.start()["browser_requested"] is False
        assert app.open()["browser_requested"] is False
        assert app.status()["state"] == "running"
    finally:
        app.stop()


def test_lifecycle_open_requires_a_running_instance(tmp_path):
    with pytest.raises(LifecycleError, match="not running"):
        Application(ROOT, tmp_path).open()


def test_lifecycle_cleans_stale_state_without_touching_projects(tmp_path):
    instance = "a" * 32
    (tmp_path / instance).mkdir()
    (tmp_path / "state.json").write_text(
        json.dumps(
            {
                "root": str(ROOT),
                "instance": instance,
                "pid": 999999999,
                "port": 8765,
            }
        )
    )
    supplied = tmp_path / "saved-project.neuron.json"
    supplied.write_text("keep this supplied data")
    assert Application(ROOT, tmp_path).stop()["state"] == "stopped"
    assert supplied.read_text() == "keep this supplied data"
    assert not (tmp_path / "state.json").exists()


def test_lifecycle_startup_failure_removes_its_control_files(tmp_path):
    root = tmp_path / "broken clone"
    (root / "web/dist/local").mkdir(parents=True)
    (root / "web/dist/local/index.html").write_text("test build")
    (root / "scripts").mkdir()
    (root / "scripts/start.py").write_text("raise SystemExit(7)")
    runtime = tmp_path / "runtime"
    with pytest.raises(LifecycleError, match="startup failed"):
        Application(root, runtime).start(free_port(), browser=False)
    assert not (runtime / "state.json").exists()
    assert not list(runtime.glob("*/heartbeat.json"))


def test_lifecycle_startup_timeout_ends_only_its_new_child(tmp_path):
    root = tmp_path / "slow clone"
    (root / "web/dist/local").mkdir(parents=True)
    (root / "web/dist/local/index.html").write_text("test build")
    (root / "scripts").mkdir()
    (root / "scripts/start.py").write_text("import time; time.sleep(10)")
    runtime = tmp_path / "runtime"
    with pytest.raises(LifecycleError, match="startup timed out"):
        Application(root, runtime, timeout=0.2).start(free_port(), browser=False)
    assert not (runtime / "state.json").exists()


def test_lifecycle_unresponsive_state_never_terminates_an_unrelated_pid(tmp_path):
    import os

    instance = "b" * 32
    (tmp_path / "state.json").write_text(
        json.dumps(
            {
                "root": str(ROOT),
                "instance": instance,
                "pid": os.getpid(),
                "port": free_port(),
            }
        )
    )
    app = Application(ROOT, tmp_path, timeout=0.2)
    assert app.status()["state"] == "unresponsive"
    with pytest.raises(LifecycleError, match="shutdown timed out"):
        app.stop()
    assert (tmp_path / "state.json").exists()
    assert (tmp_path / instance / "stop").exists()


def test_lifecycle_commands_are_serialized(tmp_path):
    import os
    import subprocess
    import sys
    import time

    root = tmp_path / "slow clone"
    (root / "web/dist/local").mkdir(parents=True)
    (root / "web/dist/local/index.html").write_text("test build")
    (root / "scripts").mkdir()
    (root / "scripts/start.py").write_text("import time; time.sleep(10)")
    runtime = tmp_path / "runtime"
    program = (
        "from pathlib import Path; from neuron_playground.lifecycle import Application; Application(Path("
        + repr(str(root))
        + "), Path("
        + repr(str(runtime))
        + "), timeout=2).start("
        + str(free_port())
        + ", browser=False)"
    )
    env = {**os.environ, "PYTHONPATH": str(ROOT / "src")}
    with subprocess.Popen(
        [sys.executable, "-c", program],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        env=env,
    ) as first:
        deadline = time.monotonic() + 3
        while not (runtime / "state.json").exists() and time.monotonic() < deadline:
            time.sleep(0.01)
        with pytest.raises(LifecycleError, match="Another app command"):
            Application(root, runtime).status()
        first.communicate(timeout=5)


def test_lifecycle_cli_survives_the_start_terminal_and_works_from_another_directory(
    tmp_path,
):
    import shutil
    import subprocess
    import sys

    root = tmp_path / "clone with spaces"
    (root / "src").mkdir(parents=True)
    shutil.copytree(
        ROOT / "src/neuron_playground",
        root / "src/neuron_playground",
        ignore=shutil.ignore_patterns("__pycache__"),
    )
    (root / "scripts").mkdir()
    for name in ["app.py", "start.py"]:
        shutil.copyfile(ROOT / "scripts" / name, root / "scripts" / name)
    (root / "web/dist/local").mkdir(parents=True)
    (root / "web/dist/local/index.html").write_text("local fixture")
    command = [sys.executable, str(root / "scripts/app.py")]

    def invoke(*args):
        return subprocess.run(
            [*command, *args, "--json"],
            cwd=tmp_path,
            capture_output=True,
            text=True,
            check=True,
            timeout=40,
        )

    try:
        started = json.loads(
            invoke("start", "--port", str(free_port()), "--no-browser").stdout
        )
        assert started["state"] == "running"
        assert json.loads(invoke("status").stdout)["pid"] == started["pid"]
        restarted = json.loads(invoke("restart", "--no-browser").stdout)
        assert restarted["pid"] != started["pid"]
        assert restarted["url"] == started["url"]
    finally:
        invoke("stop")
    assert json.loads(invoke("status").stdout)["state"] == "stopped"


@pytest.mark.parametrize("pid", [0, -1, True, 10**100])
def test_lifecycle_rejects_invalid_pids_in_managed_state(tmp_path, pid):
    (tmp_path / "state.json").write_text(
        json.dumps(
            {
                "root": str(ROOT),
                "instance": "c" * 32,
                "pid": pid,
                "port": 8765,
            }
        )
    )
    with pytest.raises(LifecycleError, match="state"):
        Application(ROOT, tmp_path).status()
