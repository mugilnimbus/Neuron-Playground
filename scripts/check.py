"""Run the project checks from any working directory."""

import argparse
import shutil
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    parser.add_argument(
        "--browser", action="store_true", help="Run Playwright with installed Chromium."
    )
    args = parser.parse_args()
    uv = ["uv", "run", "--locked", "--extra", args.device]
    commands = [
        [*uv, "ruff", "check", "src", "scripts", "tests"],
        [*uv, "pyright"],
        [*uv, "pyright", "--pythonplatform", "Windows"],
        [*uv, "pytest", "-q"],
        ["npm", "run", "check", "--prefix", "web"],
        ["npm", "run", "test", "--prefix", "web"],
        ["npm", "run", "build:demo", "--prefix", "web"],
        ["npm", "run", "build:local", "--prefix", "web"],
        ["node", "docs/architecture/check.mjs"],
    ]
    if args.browser:
        commands.append(["npm", "run", "test:browser", "--prefix", "web"])
    for command in commands:
        executable = shutil.which(command[0])
        if executable is None:
            parser.error(f"{command[0]} is unavailable.")
        print(" ".join(command), flush=True)
        subprocess.run([executable, *command[1:]], cwd=ROOT, check=True)


if __name__ == "__main__":
    main()
