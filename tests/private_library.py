"""Make two short synthetic books in an isolated desktop copy, never in data/."""
from pathlib import Path
import json
import os
import shutil
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from index_books import pdf, sources
from library5 import attach_books
from prepare import write_data
from publish import STATIC


def sample(folder, title, unit, term):
    with pdf.open() as doc:
        page = doc.new_page()
        page.insert_text((70, 100), unit, fontsize=26)
        page.insert_textbox((70, 140, 510, 500),
            f"This page is a search fixture for {title}. "
            "It tests page navigation and the independent library stored on this computer. "
            "A reader can turn to the next page or search for a term elsewhere.", fontsize=14)
        page = doc.new_page()
        with pdf.open() as scan:
            image = scan.new_page()
            image.insert_text((80, 115), term, fontsize=26)
            image.insert_text((80, 170), "Second page of the test book.", fontsize=18)
            page.insert_image(page.rect, pixmap=image.get_pixmap(matrix=pdf.Matrix(2, 2)))
        doc.save(folder / f"{title}.pdf")


def main():
    dest = ROOT / ".cache" / "reader-test"
    dest.mkdir(parents=True, exist_ok=True)
    for f in ["index_books.py", "library5.py", "index.html", *STATIC]:
        (dest / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / f, dest / f)
    env = {**os.environ, "PYTHONPATH": str(ROOT / ".cache" / "pdfdeps")}
    books = dest / "data" / "books"
    for game, unit, term in [("hh", "Tactical Squad", "Signal Lantern"), ("tow", "Paladin", "Silver River")]:
        folder = dest / game
        folder.mkdir(exist_ok=True)
        sample(folder, "Rulebook", unit, term)
        assert [name for name, _ in sources(folder, "fifth")] == ["Rulebook"]
        subprocess.run([sys.executable, str(dest / "index_books.py"), str(folder), "--game", game,
                        "--workers", "1"], env=env, check=True)
        script = (ROOT / "data" / f"{game}.js").read_text(encoding="utf-8")
        db = json.loads(script.split("=", 1)[1].rstrip(";\n"))
        db.pop("sections", None)
        attach_books(db, books, game)
        pages = db["books"][0]["pages"]
        assert unit in pages[0]["title"] and term.casefold() in pages[1]["text"].casefold()
        assert len(pages) == 2 and "sections" not in db
        write_data(game, db, dest / "data" / f"{game}.js")
    fifth = {}
    attach_books(fifth, books, "fifth")
    assert not fifth
    print("Text and scanned pages indexed. Run node tests/private-reader.cjs to test the reader.")


if __name__ == "__main__":
    main()
