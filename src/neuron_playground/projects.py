from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Any, Literal

from pydantic import Field, ValidationError

from .graph import Contract, Graph
from .training import Settings

LIMIT = 32 * 1024 * 1024


class ProjectDocument(Contract):
    version: Literal[1]
    id: str = Field(default="", max_length=80, pattern=r"^[a-zA-Z0-9_-]{1,80}$")
    name: str = Field(default="Untitled project", min_length=1, max_length=120)
    graph: Graph
    dataset: dict[str, Any]
    datasetDraft: dict[str, Any] | None = None
    savedDatasets: list[dict[str, Any]] = Field(default_factory=list, max_length=100)
    activeDatasetId: str = ""
    settings: Settings
    runs: list[dict[str, Any]] = Field(default_factory=list, max_length=20)
    prefs: dict[str, Any]


class ProjectSave(Contract):
    filename: str = Field(min_length=1, max_length=140)
    project: ProjectDocument
    revision: str | None = Field(default=None, pattern=r"^[a-f0-9]{64}$")


class ProjectError(ValueError):
    def __init__(self, detail: str, status: int = 422):
        super().__init__(detail)
        self.status = status


class ProjectStore:
    def __init__(self, directory: Path):
        self.directory = directory.expanduser().resolve()
        self.lock = Lock()

    def _path(self, filename: str) -> Path:
        if (
            not filename
            or len(filename) > 140
            or len(filename.encode("utf-8")) > 240
            or filename != filename.strip()
            or re.search(r'[<>:"/\\|?*\x00-\x1f]', filename)
            or filename.startswith(".")
            or filename.endswith((".", " "))
            or filename.split(".")[0].rstrip(" ").upper()
            in {
                "CON",
                "PRN",
                "AUX",
                "NUL",
                *[f"COM{i}" for i in range(1, 10)],
                *[f"LPT{i}" for i in range(1, 10)],
            }
        ):
            raise ProjectError(
                "Use a plain project name without folder separators or reserved characters."
            )
        if not filename.lower().endswith(".json"):
            filename += ".neuron.json"
        path = self.directory / filename
        if path.is_symlink() or path.resolve().parent != self.directory:
            raise ProjectError("Project files must stay inside the project directory.")
        return path

    @staticmethod
    def _name(path: Path) -> str:
        return re.sub(r"(?:\.neuron)?\.json$", "", path.name, flags=re.IGNORECASE)

    def _metadata(self, path: Path, raw: bytes | None = None) -> dict[str, Any]:
        stat = path.stat()
        result = {
            "filename": path.name,
            "name": self._name(path),
            "path": str(path),
            "modified": datetime.fromtimestamp(stat.st_mtime, UTC).isoformat(),
            "size": stat.st_size,
        }
        if raw is not None:
            result["revision"] = hashlib.sha256(raw).hexdigest()
        return result

    def list(self) -> dict[str, Any]:
        with self.lock:
            self.directory.mkdir(parents=True, exist_ok=True)
            entries = []
            for path in self.directory.iterdir():
                if path.suffix.lower() != ".json" or not path.is_file():
                    continue
                try:
                    self._path(path.name)
                    entries.append(self._metadata(path))
                except (ProjectError, FileNotFoundError):
                    continue
            return {
                "directory": str(self.directory),
                "projects": sorted(
                    entries, key=lambda entry: entry["modified"], reverse=True
                ),
            }

    def read(self, filename: str) -> dict[str, Any]:
        with self.lock:
            path = self._path(filename)
            if not path.is_file():
                raise ProjectError("The project file was not found.", 404)
            if path.stat().st_size > LIMIT:
                raise ProjectError("The project file exceeds 32 MiB.", 413)
            raw = path.read_bytes()
            try:
                document = ProjectDocument.model_validate_json(raw)
                project = document.model_dump(mode="json", exclude_unset=True)
                json.dumps(project, allow_nan=False)
            except (ValidationError, ValueError) as exc:
                raise ProjectError(
                    "The file is not a valid Neuron Playground project."
                ) from exc
            return {"file": self._metadata(path, raw), "project": project}

    def save(self, query: ProjectSave) -> dict[str, Any]:
        try:
            raw = json.dumps(
                query.project.model_dump(mode="json", exclude_unset=True),
                ensure_ascii=False,
                allow_nan=False,
                indent=2,
            ).encode("utf-8")
        except ValueError as exc:
            raise ProjectError("Project values must be finite JSON values.") from exc
        if len(raw) > LIMIT:
            raise ProjectError("The project file exceeds 32 MiB.", 413)
        with self.lock:
            path = self._path(query.filename)
            self.directory.mkdir(parents=True, exist_ok=True)
            if path.exists():
                if query.revision is None:
                    raise ProjectError(
                        "That project name already exists. Choose another name for Save project as.",
                        409,
                    )
                if (
                    not path.is_file()
                    or path.stat().st_size > LIMIT
                    or hashlib.sha256(path.read_bytes()).hexdigest() != query.revision
                ):
                    raise ProjectError(
                        "The project changed on disk. Open it again or use Save project as.",
                        409,
                    )
            elif query.revision is not None:
                raise ProjectError(
                    "The current project file was moved or removed. Use Save project as.",
                    409,
                )
            temporary: Path | None = None
            try:
                with tempfile.NamedTemporaryFile(
                    dir=self.directory, prefix=".save-", suffix=".tmp", delete=False
                ) as stream:
                    temporary = Path(stream.name)
                    stream.write(raw)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(temporary, path)
                return self._metadata(path, raw)
            finally:
                if temporary is not None:
                    temporary.unlink(missing_ok=True)
