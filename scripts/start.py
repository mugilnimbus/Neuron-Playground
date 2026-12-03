import argparse
import importlib.util
import sys
import threading
from pathlib import Path

import uvicorn

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(
        description="Start the local Neuron Playground app."
    )
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--managed-id", help=argparse.SUPPRESS)
    parser.add_argument("--runtime-dir", type=Path, help=argparse.SUPPRESS)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Choose a port between 1 and 65535.")
    static = ROOT / "web/dist/local"
    if not (static / "index.html").is_file():
        parser.error("Build the local app with npm run build:local --prefix web.")
    if importlib.util.find_spec("torch") is None:
        parser.error(
            "Install PyTorch with uv sync --locked --extra cpu or --extra cuda."
        )
    sys.path.insert(0, str(ROOT / "src"))
    from neuron_playground.lifecycle import open_browser
    from neuron_playground.server import create_app

    server = uvicorn.Server(
        uvicorn.Config(
            create_app(static),
            host="127.0.0.1",
            port=args.port,
            timeout_graceful_shutdown=10,
        )
    )

    def open_app():
        while not server.started and not server.should_exit:
            threading.Event().wait(0.1)
        if server.started:
            url = f"http://127.0.0.1:{args.port}/"
            log_file = ROOT / "var/app/browser.log"
            if not open_browser(url, log_file):
                print(
                    f"Browser request failed. Open {url} manually. See {log_file}",
                    file=sys.stderr,
                )

    if not args.no_browser:
        threading.Thread(target=open_app, daemon=True).start()
    if args.managed_id:
        from neuron_playground.lifecycle import run_managed

        run_managed(server, args.runtime_dir or ROOT / "var/app", args.managed_id)
    else:
        server.run()


if __name__ == "__main__":
    main()
