"""Install the locked dependencies and build the local app."""

import argparse
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument("--yes", action="store_true", help="Run setup without prompts.")
    args = parser.parse_args()
    tools = {name: shutil.which(name) for name in ("uv", "node", "npm")}
    for name, location in tools.items():
        if location is None:
            parser.error(f"Install {name} before setup.")
    commands = [
        ["uv", "sync", "--locked", "--extra", args.device],
        ["npm", "ci", "--prefix", "web"],
        ["npm", "run", "build:local", "--prefix", "web"],
        [
            "uv",
            "run",
            "--locked",
            "--extra",
            args.device,
            "python",
            "-c",
            "import torch; print('PyTorch:', torch.__version__, 'CUDA available:', torch.cuda.is_available())",
        ],
    ]
    for command in commands:
        executable = shutil.which(command[0])
        if executable is None:
            parser.error(f"{command[0]} is unavailable.")
        subprocess.run([executable, *command[1:]], cwd=ROOT, check=True)
    print("Start: uv run --no-sync python scripts/app.py start")
    print("Stop: uv run --no-sync python scripts/app.py stop")
    print("Status: uv run --no-sync python scripts/app.py status")


if __name__ == "__main__":
    main()
