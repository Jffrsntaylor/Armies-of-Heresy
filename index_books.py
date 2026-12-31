"""Build the local book index for one game from a dedicated PDF folder."""
from __future__ import annotations

import argparse
import asyncio
from concurrent.futures import ProcessPoolExecutor
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / ".cache" / "pdfdeps"))
import pymupdf as pdf

DEST = ROOT / "data" / "books"
NAMES = [
    "Rulebook", "Space Marines", "Blood Angels", "Chaos Space Marines", "Dark Eldar",
    "Grey Knights", "Imperial Guard", "Necrons", "Sisters of Battle", "Space Wolves",
    "Tau Empire", "Tyranids", "Black Templars", "Dark Angels", "Chaos Daemons", "Eldar", "Orks",
]


def clean(s):
    return re.sub(r"[ \t]+", " ", s.replace("\u00ad", "").replace("\u2019", "'").replace("\ufffd", "'")).strip()


async def ocr(pix, engine):
    from winrt.windows.graphics.imaging import BitmapPixelFormat, SoftwareBitmap
    from winrt.windows.storage.streams import DataWriter
    buf = DataWriter()
    buf.write_bytes(pix.samples)
    bmp = SoftwareBitmap.create_copy_from_buffer(buf.detach_buffer(), BitmapPixelFormat.GRAY8, pix.width, pix.height)
    result = await engine.recognize_async(bmp)
    lines = []
    for line in result.lines:
        words = list(line.words)
        if not words:
            continue
        rect = words[0].bounding_rect
        lines.append((round(rect.x/pix.width, 4), round(rect.y/pix.height, 4),
                      round(max(w.bounding_rect.height for w in words)*800/pix.height, 1), clean(line.text)))
    bmp.close()
    return lines


def scan(job):
    name, file, start, end, key = job
    folder = DEST / key
    doc = pdf.open(file)
    folder.mkdir(exist_ok=True, parents=True)
    engine = None
    count = 0
    for i in range(start, end):
        base = folder / str(i + 1)
        output = base.with_suffix(".json")
        if output.is_file() and base.with_suffix(".jpg").is_file():
            continue
        page = doc[i]
        scale = min(2250/page.rect.height, 2700/page.rect.width)
        pix = page.get_pixmap(matrix=pdf.Matrix(scale, scale), colorspace=pdf.csRGB)
        pix.save(str(base.with_suffix(".jpg")), jpg_quality=82)
        lines = []
        if len(page.get_text().strip()) >= 130:
            for b in page.get_text("dict", flags=0)["blocks"]:
                for l in b.get("lines", []):
                    spans = l["spans"]
                    s = clean("".join(x["text"] for x in spans))
                    if s:
                        x, y = l["bbox"][:2]
                        lines.append((round(x/page.rect.width, 4), round(y/page.rect.height, 4),
                                      round(max(x["size"] for x in spans), 1), s))
        else:
            if engine is None:
                from winrt.windows.media.ocr import OcrEngine
                from winrt.windows.globalization import Language
                engine = OcrEngine.try_create_from_language(Language("en-US"))
                if engine is None:
                    raise RuntimeError("Install Windows English OCR to index scanned pages")
            lines = asyncio.run(ocr(pdf.Pixmap(pdf.csGRAY, pix), engine))
        tmp = base.with_suffix(".tmp")
        tmp.write_text(json.dumps(lines, ensure_ascii=False), encoding="utf8")
        tmp.replace(output)
        count += 1
    doc.close()
    return name, count


def sources(folder, game, include_other=False):
    files = sorted((f for f in folder.iterdir() if f.is_file() and f.suffix.lower() == ".pdf"),
                   key=lambda f: f.name.casefold())
    if game == "fifth":
        for name in NAMES:
            source = next((f for f in files if re.fullmatch(
                r"(?:Codex - )?" + re.escape(name) + r"(?: - \d{4}.*| 5th)?", f.stem, re.I)), None)
            if source:
                files.remove(source)
                yield name, source
    if game != "fifth" or include_other:
        for source in files:
            yield source.stem, source


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    parser.add_argument("--game", choices=["fifth", "hh", "tow"], default="fifth",
                        help="hh and tow read every PDF directly in the specified folder")
    parser.add_argument("--include-other", action="store_true",
                        help="also read fifth-edition supplements with unrecognised filenames")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    if not args.folder.is_dir() or args.workers < 1:
        parser.error("Choose a PDF folder and at least one worker")
    books, jobs = [], []
    seen = set()
    for name, source in sources(args.folder, args.game, args.include_other):
        digest = hashlib.sha256()
        with source.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024*1024), b""):
                digest.update(chunk)
        key = digest.hexdigest()[:16]
        if key in seen:
            continue
        seen.add(key)
        if any(b["name"].casefold() == name.casefold() for b in books):
            parser.error(f"Two files use the title {name}. Give each book a distinct filename.")
        with pdf.open(source) as doc:
            if doc.needs_pass:
                parser.error(f"{source.name} needs a password. Choose a readable PDF.")
            size = len(doc)
        books.append(dict(name=name, key=key, count=size))
        jobs.extend((name, str(source), i, min(i+12, size), key) for i in range(0,size,12))
    if not books:
        parser.error("No recognised PDFs for this game")
    DEST.mkdir(parents=True, exist_ok=True)
    total = sum(b["count"] for b in books)
    print(f"Reading {total} pages in {len(books)} books", flush=True)
    with ProcessPoolExecutor(max_workers=args.workers) as workers:
        for name, count in workers.map(scan, jobs):
            if count:
                print(name, count, flush=True)
    from library5 import manifest_path
    path = manifest_path(DEST, args.game)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(books, indent=2), encoding="utf8")
    tmp.replace(path)
    print(f"Page index ready. Run python prepare.py --game {args.game} to include the library.")


if __name__ == "__main__":
    main()
