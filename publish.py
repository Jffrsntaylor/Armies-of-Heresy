"""Build a fresh, book-free GitHub Pages artifact in dist/site."""
from collections import defaultdict
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import quote

from prepare import ROOT, SOURCES, catalogue, fetch, write_data

BATTLE = ("battle.js", "battle.css", "battle-units.js", "battle-state.js", "battle-orders.js")
CODEX = ("codex.js", "codex-layout.js", "codex.css", "codex-data.js", "codex-rules.js")
CAMPAIGN = (
    "campaign.html", "campaign.js", "campaign.css", "campaign-map.js", "campaign-realm.js", "campaign-state.js",
    "campaign-data.js", "campaign-live.js", "campaign-modes.js", "campaign-modes.css",
    "campaign-logistics.js", "campaign-support.js", "campaign-terrain.js", "campaign-operations.js",
    "campaign-operations.css", "campaign-atlas.js", "campaign-atlas.css",
    "campaign-muster.js", "campaign-lobby.js", "campaign-lobby.css", "campaign-home.css",
    "campaign-wire.js", "campaign-fog.js", "campaign-orders.js", "campaign-orders.css",
)
STATIC = (
    *CAMPAIGN,
    *BATTLE,
    *CODEX,
    "style.css", "engine.js", "validation.js", "references.js", "icons.js", "app.js", "reader.js", "quick.js",
    "assets/battles.png", "assets/imperium.png", "assets/portraits.png",
    "assets/fifth-portraits.png", "assets/seal.svg", "assets/cinzel.woff2",
    "assets/source-sans-3.woff2", "assets/cinzel-LICENSE.txt", "assets/source-sans-3-LICENSE.txt",
    "assets/icon-180.png", "assets/icon-192.png", "assets/icon-512.png",
    "offline.js", "manifest.webmanifest",
)
GRAPH = tuple(f"data/{game}.js" for game in SOURCES)
PAGES = {"index.html", *STATIC, *GRAPH}
PROSE = {"description", "text", "ability", "act of faith", "gift", "notes",
         "note", "oath", "power", "test of faith", "effect"}
JSON_VALUE = re.compile(rb'"(?:description|\$text|value)"\s*:\s*("(?:[^"\\]|\\.)*")')
XML_VALUE = re.compile(rb'>([^<>]+)<')


def split_descriptions(game, folder, db):
    """Keep names, mechanics and pointers in the graph. Resolve prose on device."""
    if {"sections", "books"} & db.keys() or any("pages" in n for n in db["nodes"].values()):
        raise ValueError("Private library detected")
    pending = defaultdict(list)
    for key, rule in db["rules"].items():
        if rule.get("text"):
            pending[rule["text"]].append([key])
            rule["text"] = ""
    for key, p in db["profiles"].items():
        for field, value in p["stats"].items():
            if value and (field.lower() in PROSE or len(value) > 90):
                pending[value].append([key, field])
                p["stats"][field] = None

    repo, rev = SOURCES[game]
    sources = []
    files = [p for p in folder.iterdir() if p.suffix in (".cat", ".gst", ".json")]
    for path in sorted(files, key=lambda p: (-p.stat().st_size, p.name)):
        raw = path.read_text(encoding="utf-8-sig").encode("utf-8")
        is_json = path.suffix == ".json"
        spans = []
        for match in (JSON_VALUE if is_json else XML_VALUE).finditer(raw):
            value = (json.loads(match[1]) if is_json else unescape(match[1].decode())).strip()
            targets = pending.pop(value, None)
            if targets:
                spans.append([match.start(1), len(match[1]), targets])
        if spans:
            sources.append({
                "url": f"https://raw.githubusercontent.com/{repo}/{rev}/{quote(path.name)}",
                "sha": sha256(raw).hexdigest(), "spans": spans,
                "key": sha256(raw + json.dumps([s[:2] for s in spans]).encode()).hexdigest(),
            })
    if pending:
        raise ValueError(f"{game}: {len(pending)} unmapped descriptions")
    db["references"] = sources
    print(f"{game} references from {len(sources)} pinned files")


def verify(folder, *, previous=False):
    found = {p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()}
    expected = PAGES | {"sw.js"}
    if previous:
        expected -= {"references.js", "validation.js", "quick.js", *BATTLE, *CODEX, *CAMPAIGN} - found
    if found != expected or any(p.is_symlink() for p in folder.rglob("*")):
        raise ValueError("Unexpected files or links in the Pages artifact")
    for game in SOURCES:
        data = (folder / "data" / (game+".js")).read_text(encoding="utf8")
        db = json.loads(data.split("=", 1)[1].rstrip(";\n"))
        if ({"books", "sections"} & db.keys() or any("pages" in n for n in db["nodes"].values())
                or any(r.get("text") for r in db["rules"].values()) or not db["references"]):
            raise ValueError(f"Unsafe public catalogue for {game}")


def build():
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    dest = dist / "site"
    with tempfile.TemporaryDirectory(dir=dist) as tmp:
        folder = Path(tmp) / "site"
        for name in STATIC:
            out = folder / name
            out.parent.mkdir(exist_ok=True, parents=True)
            source = ROOT / name
            if source.is_symlink():
                raise ValueError("Refusing a linked asset")
            shutil.copyfile(source, out)
        html = (ROOT / "index.html").read_text(encoding="utf8")
        html = html.replace("</head>", """  <link rel="manifest" href="manifest.webmanifest">
  <link rel="apple-touch-icon" href="assets/icon-180.png">
  <meta name="theme-color" content="#171719">
  <meta name="app-release" content="__VERSION__">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="referrer" content="no-referrer">
</head>""").replace('<script src="app.js">', '<script src="offline.js"></script>\n  <script src="app.js">')
        # Hosts without worker support must also request matching code and styles.
        html = re.sub(r'((?:src|href)="[\w./-]+\.(?:css|js))"', r'\1?v=__VERSION__"', html)
        (folder / "index.html").write_text(html, encoding="utf8")
        for game in SOURCES:
            upstream = fetch(game)
            db = catalogue(game, upstream)
            split_descriptions(game, upstream, db)
            write_data(game, db, folder / "data" / (game+".js"))
        worker = (ROOT / "sw.js").read_text(encoding="utf8").replace("__FILES__", json.dumps(sorted(PAGES)))
        digest = sha256(worker.encode())
        for path in sorted(PAGES):
            digest.update((folder / path).read_bytes())
        release = digest.hexdigest()[:20]
        for filename in ("index.html", "campaign.html"):
            page = folder / filename
            content = page.read_text(encoding="utf8").replace("__VERSION__", release)
            page.write_text(content, encoding="utf8")
        worker = worker.replace("__VERSION__", release)
        (folder / "sw.js").write_text(worker, encoding="utf8")
        verify(folder)
        if dest.exists():
            # Only replace a previous artifact built by this command.
            if dest.is_symlink():
                raise ValueError("Unexpected dist/site folder")
            # A previously verified build may predate a new static asset.
            verify(dest, previous=True)
            dest.rename(Path(tmp) / "previous")
        folder.rename(dest)
    print(f"Ready to publish {len(PAGES)+1} files from dist/site")


if __name__ == "__main__":
    build()
