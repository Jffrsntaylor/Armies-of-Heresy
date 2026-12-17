# Armies of Heresy

Build an army, equip its units and look up rules on one screen. Armies of Heresy is an unofficial offline roster builder for **The Horus Heresy (2nd Edition)**, **Warhammer 40,000 (5th Edition)** and **Warhammer: The Old World**.

![Space Marines example showing the unit catalogue, army roster and Tactical Squad reference sheet](assets/roster-preview.png)

Choose a faction, mix in allies, track points and export a printable list. Your rosters stay in your browser. You can also search your own 40K 5th Edition PDFs alongside the catalogue.

## Open the app

On Windows, double-click **Start.cmd**. On a new checkout this uses Python 3.10 or newer and an internet connection to prepare the catalogues. Once built, open **index.html** directly in Chrome or Edge, even offline. All fonts and illustrations are local.

For manual setup, run `python prepare.py` from this folder, then open `index.html`. On macOS or Linux use `python3`. The catalogue importer uses the Python standard library. It caches the original files under `.cache/` and generates `data/hh.js`, `data/fifth.js` and `data/tow.js`. To rebuild one system use `python prepare.py --game fifth`, substituting `hh` or `tow` as needed. To use your own compatible catalogue folder, add `--source "path/to/folder"` with the matching game. Keep all of its system and library files together.

## Build a list

1. Pick a system in the header. The first visit opens an editable example for each game. **New roster** starts an empty list. Choose an allegiance, army and points limit. Select the roster name to revise them.
2. In **Unit catalogue**, search or filter by role. Select a name to preview it. The **+** button adds a copy with its starting equipment.
3. Expand a unit in **Army roster**. Expand its model or sergeant to see the choices underneath. A purchase under a repeated model applies to each copy. For a specialist, reduce the count of ordinary models and increase the count with options. Use **Custom item** for a named adjustment, including a negative correction. The unit menu duplicates or removes that unit.
4. **Add allies** adds a second army. The two catalogue tabs choose which army receives the next unit. Both armies spend the same budget. Replacing a detachment removes its units after confirmation. Undo and redo work during the active editing session.
5. The parchment shows the selected profile. Scroll through its special rules and equipment, then open any entry with **+** for details. Press **/** for reference search across the active game. Choose a result with the arrow keys and Enter, or click it.
6. **My rosters** lists saved armies and imports roster JSON. **Export** saves editable JSON, plain text, or a printable list. Browser storage is specific to this browser profile and location. Export JSON backups before moving the folder, changing browsers or clearing browser data.

## 40K 5th Edition

Select **40K · 5th** and choose Imperium, Chaos or Xenos. The first visit opens a Space Marines example. Open a unit's **Wargear** and expand a weapon to see its profile. Recognised weapon types such as Rapid Fire and Gauss expand in place. Quick reference searches the full edition. Results include variants from different armies, with the active army prioritised.

### Optional personal PDF library on Windows

The catalogue works independently of this step. To add your own books, put the PDFs together in one folder. The indexer recognises `Rulebook 5th.pdf`, `Codex - Space Marines - 2008.pdf`, `Codex - Grey Knights 5th.pdf` and similar filenames. Use the army names in `index_books.py`. The indexer uses Windows English OCR for scans. This setup was tested with Python 3.12.

```powershell
python -m pip install --target .cache/pdfdeps pymupdf winrt-Windows.Media.Ocr winrt-Windows.Graphics.Imaging winrt-Windows.Globalization winrt-Windows.Storage.Streams winrt-Windows.Foundation winrt-Windows.Foundation.Collections
python index_books.py "C:\path\to\your\5th edition books"
python prepare.py --game fifth
```

Reload the app. Select **Books** beside Quick reference to browse, filter to a codex, search all pages or jump to a PDF page number. The left and right arrow keys turn pages. Click an image to zoom. Escape closes the reader without changing the roster. On a phone use **Reference** then **Books** and **Find**.

The **Codex** button opens a suggested matching unit page. Try **Feel No Pain** or **Deep Strike** in Quick reference for a section from the core rules. Select **View original** for diagrams, tables and surrounding paragraphs. Page controls count from the first PDF page, including covers. Automatic recognition can miss words, split sections and link to the wrong entry. Page layout hints are tuned to particular English printings.

The indexer creates private JPEG pages and search text under `data/books/`. The generated `data/fifth.js` also includes the text. Re-run the last two commands after adding books. Existing rendered pages are reused. The latest input folder determines the active library. To disconnect the library, move `data/books/` outside the project and rebuild `fifth`.

## Data and accuracy

These are pinned community snapshots. The [Heresy XML catalogue](https://github.com/ColeyD123/horus-heresy-2nd-edition/tree/068ff339b5e97c79c44b77522862da7941eb5315) supplies 29 army catalogues including all 18 Legiones Astartes. The [Old World JSON catalogue](https://github.com/davyalders/Warhammer-The-Old-World/tree/8c53b44a0296fb6b6ef3d8e75febc72b9377164e) supplies 47 catalogues including alternate lists and Renegades variants. Thanks to the BattleScribe, BSData and New Recruit community contributors.

The [40K 5th Edition XML catalogue](https://github.com/Pres323/WH40K5E-ImperialGuard/tree/00f7ae247fbaf7388fa85f47e4f9eab7bb315828) supplies 639 unit entries across 22 lists. These include Witch Hunters and five Imperial Armour lists. Additional Forge World units are grouped under Imperial Armour. Dedicated transports are usually options inside a unit. The importer filters out marked homebrew options and Apocalypse roles. Independent catalogue entries and optional PDF search results can differ.

The app calculates points and implements common defaults, swaps, min/max choices, quantity scaling and some conditional modifiers. The builder allows narrative combinations. It does not implement a full tournament validator. Check force organisation, allies, Rites of War, restricted entries, cross-unit unlocks, magic item budgets, unusual price or stat modifiers and errata against your books. Repeated copies under a single model choice share their equipment. Profile and rule coverage depends on the source files. Some entries have no written description. Portraits represent broad unit types.

## Sharing the project

Share the source, original artwork, tests and font licenses. Keep **data/**, **.cache/**, PDFs, screenshots of books and personal roster exports local. Generated folders and PDFs are excluded by `.gitignore`. A fresh clone runs the catalogue importer on first setup. A static host serving the repository alone would lack the generated data. This project makes no claim to the names, game rules or catalogue contents. It is unaffiliated with Games Workshop.

The [artwork notes](assets/ART.md) include the image prompts. Fonts are provided with their SIL Open Font License notices.

## Checks

After catalogue setup, run `node --test tests/rosters.cjs` with Node 20 or newer to verify every starting entry and a selection of model, equipment, search and pricing cases. For optional browser tests, install Playwright in a development environment, have Chrome available, and run `node tests/browser.cjs`. The tests launch a separate temporary profile and write screenshots under `.cache/`.
