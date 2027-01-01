"""Build the single hosted worker from the same campaign rules used offline."""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parts = []
for name in ("logistics", "support", "terrain", "state", "fog", "wire"):
    source = (root / f"campaign-{name}.js").read_text(encoding="utf-8")
    source = re.sub(r'if\(typeof module!=="undefined"\)module.exports=\w+;', "", source)
    source = re.sub(r'typeof module==="undefined"\?(\w+):require\("[^"]+"\)', r"\1", source)
    parts.append(source.strip())

worker = (root / "rooms/worker.mjs").read_text(encoding="utf-8")
for name in ("Fog", "Wire"):
    worker = worker.replace(f'import {name} from "../campaign-{name.lower()}.js";',
                            f"const {name}=Campaign{name};")
parts.append(worker)
Path(sys.argv[1]).write_text("\n\n".join(parts), encoding="utf-8", newline="\n")
