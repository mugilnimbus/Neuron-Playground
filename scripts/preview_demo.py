"""Serve the Pages build at a local repository subpath."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copytree

ROOT = Path(__file__).resolve().parents[1]


def main():
    site = ROOT / "var/pages"
    copytree(ROOT / "web/dist/demo", site / "neuron-playground", dirs_exist_ok=True)
    handler = partial(SimpleHTTPRequestHandler, directory=str(site))
    with ThreadingHTTPServer(("127.0.0.1", 4173), handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
