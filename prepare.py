"""Build local, offline catalogue scripts from pinned community data (Python 3.10+)."""
from __future__ import annotations

import argparse
import importlib
import json
import shutil
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parent
CACHE = ROOT / ".cache"
SOURCES = {
    "fifth": ("Pres323/WH40K5E-ImperialGuard", "00f7ae247fbaf7388fa85f47e4f9eab7bb315828"),
    "hh": ("ColeyD123/horus-heresy-2nd-edition", "068ff339b5e97c79c44b77522862da7941eb5315"),
    "tow": ("davyalders/Warhammer-The-Old-World", "8c53b44a0296fb6b6ef3d8e75febc72b9377164e"),
}


def fetch(game: str) -> Path:
    repo, revision = SOURCES[game]
    name = f"{repo.split('/')[1]}-{revision}"
    dest = CACHE / name
    if dest.is_dir():
        return dest
    CACHE.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        path = Path(tmp)
        folder = path / name
        folder.mkdir()
        print(f"Downloading {repo} at {revision[:8]}...")
        request = Request(f"https://codeload.github.com/{repo}/zip/{revision}",
                          headers={"User-Agent": "Armies-of-Heresy-catalogue-import"})
        with urlopen(request, timeout=90) as response, (path / "source.zip").open("wb") as stream:
            shutil.copyfileobj(response, stream)
        with ZipFile(path / "source.zip") as bundle:
            for info in bundle.infolist():
                p = Path(info.filename)
                if (p.parent.as_posix() == name and p.suffix in {".gst", ".cat", ".json"}
                        and ":" not in p.name and info.file_size < 32_000_000):
                    with bundle.open(info) as src, (folder / p.name).open("wb") as out:
                        shutil.copyfileobj(src, out)
        if not any(folder.iterdir()):
            raise ValueError("No catalogue files found in archive")
        folder.rename(dest)
    return dest


def check(db):
    if not db["factions"]:
        raise ValueError("No playable factions")
    for faction in db["factions"]:
        if not faction["units"]:
            raise ValueError(f"No units for {faction['name']}")
        for uid in faction["units"]:
            if not db["nodes"][uid].get("role"):
                raise ValueError(f"Missing role on {uid}")
    for uid, node in db["nodes"].items():
        for key in ("children", "rules", "profiles"):
            for ref in node.get(key, []):
                if ref not in db["nodes" if key == "children" else key]:
                    raise ValueError(f"Unknown {key} reference {ref} on {uid}")


def catalogue(game: str, folder: Path):
    print(f"Compiling {folder.name}...")
    db = importlib.import_module(game).build(folder)
    check(db)
    db["revision"] = SOURCES[game][1]
    return db


def write_data(game, db, output):
    output.parent.mkdir(exist_ok=True)
    tmp = output.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8") as f:
        f.write(f'window.catalogues["{game}"]=')
        json.dump(db, f, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
        f.write(";\n")
    tmp.replace(output)
    print(f"{len(db['factions'])} armies, {sum(len(f['units']) for f in db['factions'])} faction entries, "
          f"{len(db['profiles'])} profiles, {len(db['rules'])} rules. Saved {output.name}.")


def compile_data(game: str, local: Path | None = None):
    db = catalogue(game, local or fetch(game))
    if local:
        db["revision"] = "local"
    if game == "fifth":
        # Only the local desktop command may attach a personal library.
        from library5 import attach_books
        attach_books(db, ROOT / "data" / "books")
    write_data(game, db, ROOT / "data" / f"{game}.js")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game", choices=SOURCES)
    parser.add_argument("--source", type=Path, help="Local folder of compatible data (requires --game)")
    options = parser.parse_args()
    if options.source and not options.game:
        parser.error("--source requires --game")
    for system in [options.game] if options.game else SOURCES:
        compile_data(system, options.source)
