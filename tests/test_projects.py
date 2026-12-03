import json
import subprocess
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from neuron_playground.server import create_app
from neuron_playground.training import Settings


@pytest.fixture
def project():
    graph = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                "import {blankNetwork} from './web/src/layers.ts'; console.log(JSON.stringify(blankNetwork(2)))",
            ],
            text=True,
        )
    )
    data = {
        "samples": [],
        "seed": 7,
        "validation": 0.2,
        "test": 0.2,
        "normalize": False,
    }
    return {
        "version": 1,
        "name": "Spiral lesson",
        "graph": graph,
        "dataset": data,
        "datasetDraft": {**data, "samples": [{"x": [1, 2], "y": [], "weight": 1}]},
        "settings": Settings().model_dump(),
        "runs": [],
        "prefs": {
            "domain": [-3, 3],
            "samples": 101,
            "units": "",
            "probe": [0, 0],
            "selected": "n0",
            "theme": "dark",
            "grid": True,
            "legend": True,
        },
    }


def test_projects_round_trip_and_update_preserve_the_entire_document(tmp_path, project):
    client = TestClient(create_app(project_dir=tmp_path))
    result = client.post(
        "/api/projects/save", json={"filename": "Spiral lesson", "project": project}
    )
    assert result.status_code == 200, result.text
    saved = result.json()
    assert Path(saved["path"]).parent == tmp_path
    assert saved["filename"] == "Spiral lesson.neuron.json"
    assert len(saved["revision"]) == 64
    fresh = TestClient(create_app(project_dir=tmp_path))
    assert fresh.get("/api/projects/" + saved["filename"]).json()["project"] == project
    project["graph"]["nodes"][2]["bias"] = 0.75
    updated = client.post(
        "/api/projects/save",
        json={
            "filename": saved["filename"],
            "revision": saved["revision"],
            "project": project,
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["revision"] != saved["revision"]
    assert json.loads(Path(saved["path"]).read_text()) == project
    listing = client.get("/api/projects").json()
    assert listing["directory"] == str(tmp_path)
    assert [entry["filename"] for entry in listing["projects"]] == [saved["filename"]]


def test_projects_save_as_refuses_existing_names(tmp_path, project):
    client = TestClient(create_app(project_dir=tmp_path))
    payload = {"filename": "existing", "project": project}
    saved = client.post("/api/projects/save", json=payload).json()
    original = Path(saved["path"]).read_bytes()
    project["name"] = "Another project"
    assert client.post("/api/projects/save", json=payload).status_code == 409
    assert Path(saved["path"]).read_bytes() == original


def test_projects_save_refuses_external_changes_and_missing_files(tmp_path, project):
    client = TestClient(create_app(project_dir=tmp_path))
    saved = client.post(
        "/api/projects/save", json={"filename": "lesson", "project": project}
    ).json()
    path = Path(saved["path"])
    path.write_text('{"edited_elsewhere": true}')
    payload = {
        "filename": saved["filename"],
        "revision": saved["revision"],
        "project": project,
    }
    assert client.post("/api/projects/save", json=payload).status_code == 409
    assert json.loads(path.read_text()) == {"edited_elsewhere": True}
    path.unlink()
    assert client.post("/api/projects/save", json=payload).status_code == 409
    assert not path.exists()


@pytest.mark.parametrize(
    "filename",
    [
        "../escape",
        "sub/folder",
        "sub\\folder",
        ".hidden",
        "CON",
        "NUL.json",
        "bad:name",
        "trailing.",
        "漢" * 90,
    ],
)
def test_projects_refuse_unsafe_and_nonportable_file_names(tmp_path, project, filename):
    client = TestClient(create_app(project_dir=tmp_path))
    assert (
        client.post(
            "/api/projects/save", json={"filename": filename, "project": project}
        ).status_code
        == 422
    )
    assert not list(tmp_path.iterdir())


def test_projects_refuse_symlinks_outside_the_project_folder(tmp_path, project):
    directory = tmp_path / "projects"
    directory.mkdir()
    outside = tmp_path / "outside.json"
    outside.write_text("keep me")
    try:
        (directory / "linked.json").symlink_to(outside)
    except OSError:
        pytest.skip("This environment cannot create symlinks.")
    client = TestClient(create_app(project_dir=directory))
    assert client.get("/api/projects/linked.json").status_code == 422
    assert (
        client.post(
            "/api/projects/save", json={"filename": "linked.json", "project": project}
        ).status_code
        == 422
    )
    assert outside.read_text() == "keep me"
    assert client.get("/api/projects").json()["projects"] == []


def test_projects_reject_invalid_or_oversized_files(tmp_path):
    client = TestClient(create_app(project_dir=tmp_path))
    (tmp_path / "broken.json").write_text("not json")
    assert client.get("/api/projects/broken.json").status_code == 422
    assert client.get("/api/projects/absent.json").status_code == 404
    (tmp_path / "large.json").write_bytes(b" " * (32 * 1024 * 1024 + 1))
    assert client.get("/api/projects/large.json").status_code == 413


def test_projects_failed_replacement_preserves_original_and_cleans_temporary_file(
    tmp_path, project, monkeypatch
):
    from neuron_playground import projects

    client = TestClient(create_app(project_dir=tmp_path))
    saved = client.post(
        "/api/projects/save", json={"filename": "safe", "project": project}
    ).json()
    path = Path(saved["path"])
    original = path.read_bytes()

    def refuse(*args):
        raise OSError("simulated disk failure")

    monkeypatch.setattr(projects.os, "replace", refuse)
    project["name"] = "Changed"
    result = client.post(
        "/api/projects/save",
        json={
            "filename": saved["filename"],
            "revision": saved["revision"],
            "project": project,
        },
    )
    assert result.status_code == 500
    assert path.read_bytes() == original
    assert sorted(file.name for file in tmp_path.iterdir()) == [saved["filename"]]
