"""Start, stop, restart, inspect, or open the local app."""

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
from neuron_playground.lifecycle import Application, LifecycleError


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", choices=["start", "stop", "restart", "status", "open"]
    )
    parser.add_argument(
        "--port", type=int, help="Port for start or restart (default 8765)."
    )
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="Do not open a browser after start or restart.",
    )
    parser.add_argument(
        "--json", action="store_true", help="Print machine-readable state."
    )
    args = parser.parse_args()
    if args.port is not None and args.command not in ("start", "restart"):
        parser.error("--port is only valid with start or restart.")
    app = Application(ROOT)
    try:
        if args.command in ("start", "restart"):
            state = getattr(app, args.command)(args.port, browser=not args.no_browser)
        else:
            state = getattr(app, args.command)()
        if args.json:
            print(json.dumps(state))
        else:
            print("Neuron Playground:", state["state"])
            if state["url"]:
                print("URL:", state["url"])
                print("PID:", state["pid"])
            print("Log:", state["log"])
            if "browser_log" in state:
                print("Browser log:", state["browser_log"])
            if state.get("browser_requested") is False:
                print("Browser request failed. Open the URL manually.", file=sys.stderr)
        return (
            1
            if (
                state["state"] == "unresponsive"
                or (args.command == "open" and state.get("browser_requested") is False)
            )
            else 0
        )
    except (LifecycleError, OSError) as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        print("App command cancelled.", file=sys.stderr)
        return 130


if __name__ == "__main__":
    raise SystemExit(main())
