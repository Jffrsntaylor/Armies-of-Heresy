"""Attach local searchable pages and optional fifth-edition layout hints."""
import json
import re
import unicodedata


# Known page layouts. Check both the page count and a landmark before
# prioritising army list pages above background, summaries and examples.
# Each entry gives the list interval, a landmark and exceptions for OCR or names.
LAYOUTS = {
    ("Space Marines", 148): (131, 145, 136, "Tactical Squad", {
        132: ["Kor'sarro Khan"], 140: ["Legion of the Damned"],
        141: ["Assault Squad"], 144: ["Land Raider", "Land Raider Crusader"]}),
    ("Blood Angels", 100): (84, 97, 90, "Tactical Squad", {
        84: ["The Sanguinor", "Mephiston"], 85: ["Tycho"], 87: ["Furioso Librarian"],
        91: ["Death Company Dreadnought"], 95: ["Space Marine Bike Squad"],
        96: ["Stormraven Gunship", "Blood Angels Predator"],
        97: ["Blood Angels Vindicator", "Blood Angels Whirlwind"]}),
    ("Chaos Space Marines", 104): (90, 102, 94, "Chaos Terminators", {
        90: ["Typhus", "Fabius Bile"], 91: ["Kharn the Betrayer", "Lucius the Eternal"],
        92: ["Chaos Lord"], 96: ["Chaos Space Marines"], 100: ["Obliterators"]}),
    ("Dark Eldar", 100): (84, 95, 91, "Wyches", {89: ["Wracks"]}),
    ("Grey Knights", 100): (84, 97, 93, "Justicar Thawn", {84: ["Lord Kaldor Draigo"]}),
    ("Imperial Guard", 108): (92, 105, 98, "Infantry Platoon", {}),
    ("Necrons", 100): (90, 97, 93, "Necron Warriors", {96: ["Canoptek Scarabs"]}),
    ("Sisters of Battle", 10): (2, 10, 7, "Retributor", {7: ["Retributor Squad"]}),
    ("Space Wolves", 100): (84, 96, 91, "Grey Hunters", {}),
    ("Tau Empire", 68): (34, 49, 42, "Sniper Drone Teams", {
        34: ["Commander (Shas'el)", "Commander (Shas'o)"], 36: ["XV8 Crisis Battlesuit Team"],
        37: ["Stealth Team"], 38: ["Fire Warrior Team"], 39: ["Kroot Carnivore Squad"],
        40: ["Gun Drone Squadron", "Pathfinder Team"], 41: ["Piranha Light Skimmer Team", "Vespid Stingwings"],
        42: ["XV88 Broadside Battlesuit Team"], 43: ["Skyray Missile Gunship", "Hammerhead Gunship"],
        44: ["Aun'Va and Honour Guard"], 46: ["O'Shovah - Commander Farsight"],
        48: ["O'Shaserra - Commander Shadowsun"]}),
    ("Tyranids", 98): (86, 95, 86, "Hive Tyrant", {92: ["Tyranid Shrikes"]}),
}


def fold(text):
    text = unicodedata.normalize("NFKD", text).lower().replace("'", "")
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def tidy(text):
    text = re.sub(r"\b(?:[A-Z] ){2,}[A-Z]\b", lambda m: m[0].replace(" ", ""), text)
    return re.sub(r"(?<=\w)-\s+(?=[a-z])", "", text).strip()


def core_sections(rows):
    # The rulebook has two columns. A number of PDFs emit the right column first.
    for right in [False, True]:
        column = sorted((r for r in rows if (r[0] >= .49) == right and .02 < r[1] < .95),
                        key=lambda r: (r[1], r[0]))
        title, prev, body = "", 0, []
        for x, y, size, raw in column:
            s = raw.strip()
            if not s:
                continue
            if size >= 11.4 and s.isupper() and len(s) > 2:
                if title and not body and y - prev < .028:
                    title += " " + s
                else:
                    if title:
                        yield title, body
                    title, body = s, []
            elif title:
                if size > 10.5 or (y - prev > .065 and body):
                    yield title, body
                    title, body = "", []
                elif size <= 10.5:
                    if y - prev > .019 and body:
                        body.append("\n\n")
                    body.append(s)
            prev = y
        if title:
            yield title, body


def extract(book, folder, sections, game="fifth"):
    pages = []
    core = game == "fifth" and book["name"] == "Rulebook"
    for number in range(1, book["count"] + 1):
        rows = json.loads((folder / f"{number}.json").read_text(encoding="utf8"))
        heads = []
        if core and 11 <= number <= 105:
            for title, content in core_sections(rows):
                title = title.rstrip(" *").title()
                if len(fold(title)) < 3 or len(title) > 78:
                    continue
                heads.append(title)
                body = tidy(" ".join(content).replace(" \n\n ", "\n\n"))
                if len(body) > 60 and title not in ("Example", "Summary"):
                    sections.append(dict(name=title, text=body, page=number, book=book["name"],
                                         source=f"5th Edition · Rulebook · p. {number-9}"))
        if not heads:
            for _, y, size, raw in sorted(rows, key=lambda row: -row[2]):
                s = tidy(re.split(r"\.{2,}", raw)[0]).strip(" -~:•")
                prominent = game != "fifth" and y < .5 and size >= 14
                if y < .94 and 4 <= len(s) <= 55 and (s.isupper() or prominent) and len(fold(s)) > 3:
                    heads.append(s.title())
        text = "\n".join(tidy(raw) for x,y,size,raw in rows)
        pages.append(dict(title=" · ".join(dict.fromkeys(heads[:3]))[:95], text=text))
    return pages


def manifest_path(directory, game):
    return directory / {"fifth": "manifest.json", "hh": "manifest-hh.json", "tow": "manifest-tow.json"}[game]


def attach_books(db, directory, game="fifth"):
    manifest = manifest_path(directory, game)
    if not manifest.exists():
        return
    books = json.loads(manifest.read_text(encoding="utf8"))
    sections, by_book = [], {}
    for book in books:
        if not re.fullmatch(r"[a-f0-9]{16}", book["key"]):
            raise ValueError("Invalid local book identifier")
        pages = extract(book, directory / book["key"], sections, game)
        book["pages"] = pages
        if game != "fifth":
            continue
        by_book[book["name"]] = [
            (fold(page["title"]), fold(page["text"]), {
                fold(re.split(r"\.{2,}", line)[0]) for line in page["text"].splitlines() if len(line) < 100
            }) for page in pages
        ]
    db["books"] = books
    if game != "fifth":
        # Page layouts differ between printings. The reader searches the
        # indexed text, and readers can pin the page from their own edition.
        return
    db["sections"] = sections
    indexed = {b["name"]: b["pages"] for b in books}
    for faction in db["factions"]:
        book = faction["name"]
        if book not in by_book:
            continue
        layout = LAYOUTS.get((book, len(by_book[book])))
        start, end, hints = 0, 0, {}
        if layout and fold(layout[3]) in by_book[book][layout[2]-1][1]:
            start, end = layout[:2]
            hints = {name: page for page, names in layout[4].items() for name in names}
        labels = {}
        for uid in faction["units"]:
            node = db["nodes"][uid]
            if node.get("expansion"):
                continue
            if book == "Imperial Guard" and start and node["name"] == "Infantry Platoon":
                # The optional squads are on the page following the command squad.
                for cid in node.get("children", []):
                    child = db["nodes"][cid]
                    page = 98 if child["name"] == "Platoon Command Squad" else 99
                    if fold(child["name"]) in by_book[book][page-1][1]:
                        child["pages"] = [page]
            base = re.sub(r" in Terminator Armour$", "", node["name"])
            if base in ("Terminator Librarian", "Terminator Reclusiarch", "Terminator Captain", "Terminator Chaplain"):
                base = base.removeprefix("Terminator ")
            label = fold(base)
            results = []
            for page, (heading, text, lines) in enumerate(by_book[book], 1):
                if page == hints.get(base):
                    results.append((100, page))
                    continue
                if " " + label + " " not in " " + text + " ":
                    continue
                score = 8 * (label in lines) + 4 * (label in heading)
                if start <= page <= end:
                    score += 18
                    if any(line.startswith(label + " ") for line in lines):
                        score += 4
                score += 3 * (page > len(by_book[book]) * .7 and "wargear" in text)
                score += min(2, text.count(label))
                results.append((score, page))
            if results:
                node["pages"] = [p for _, p in sorted(results, reverse=True)[:3]]
                best = node["pages"][0]
                if start <= best <= end:
                    labels.setdefault(best, []).append(node["name"])
        # Let searches for canonical spellings reach a scanned list entry
        # even when its decorated heading was completely lost during OCR.
        for page, names in labels.items():
            entry = indexed[book][page-1]
            entry["title"] = " · ".join(names[:3]) + (" …" if len(names) > 3 else "")
            entry["text"] = " · ".join(names) + "\n" + entry["text"]
