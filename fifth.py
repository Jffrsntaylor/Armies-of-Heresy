"""Warhammer 40,000 5th edition catalogue adapter. Only read data, never execute it."""
from __future__ import annotations

from hashlib import blake2s
from pathlib import Path
import re
from xml.etree import ElementTree as ET


IMPERIUM = {
    "Black Templars", "Blood Angels", "Dark Angels", "Grey Knights", "Imperial Guard",
    "Sisters of Battle", "Space Marines", "Space Wolves", "Witch Hunters",
}
CHAOS = {"Chaos Daemons", "Chaos Space Marines"}
XENOS = {"Dark Eldar", "Eldar", "Necrons", "Orks", "Tau Empire", "Tyranids"}
OTHER_ROLES = {
    "Honour Guard": "Retinues", "Command Squad": "Retinues",
    "Triarch Praetorians": "Elites", "Chaplain": "HQ",
}
POINTS = "6f18-a8fc-2c5b-9517"
HOMEBREW = "0d75-b87c-69ae-f778"
FORGE_WORLD = "484c-5d0e-ee6d-1ece"
STATS = {"Unit", "Vehicle", "Walker Vehicle", "Super-Heavy Vehicle", "Super-Heavy Walker"}


def entries(el, *keys):
    for key in keys:
        yield from el.iterfind(f"{key}/*")


def name(el):
    return (el.get("name") or "").strip()


def clean(**fields):
    return {key: value for key, value in fields.items() if value}


def number(value):
    val = float(value or 0)
    return int(val) if val.is_integer() else val


def parse(file):
    root = ET.parse(file).getroot()
    for row in root.iter():
        row.tag = row.tag.split("}")[-1]
    return root


def flags(parts):
    cats = {name(cat) for row in parts for cat in entries(row, "categoryLinks")}
    gates = {cond.get("childId") for row in parts for mod in entries(row, "modifiers", "modifierGroups")
             if mod.get("field") == "hidden" for cond in mod.iter("condition")}
    return "Homebrew" in cats or HOMEBREW in gates, "Forgeworld" in cats or FORGE_WORLD in gates


def bounds(parts, kind, parent_max):
    lower, upper = 0, None
    for row in parts:
        for c in entries(row, "constraints"):
            if c.get("scope") not in {"self", "parent"} or c.get("field") != "selections":
                continue
            val = int(number(c.get("value")))
            if c.get("type") == "min":
                lower = max(lower, val)
            elif c.get("type") == "max" and val > 0:
                upper = min(upper or val, val)
    if upper is None:
        upper = 999 if kind == "group" else parent_max if kind == "model" else 1
    return lower, max(upper, lower)


class Reader:
    def __init__(self, folder):
        self.book = ""
        self.db = {"edition": "fifth", "nodes": {}, "profiles": {}, "rules": {}, "factions": []}
        self.sources = {f.stem: parse(f) for f in sorted(folder.glob("*.cat"))}
        self.system = parse(next(folder.glob("*.gst")))
        self.index = {}
        self.select_book(self.system)
        self.register_shared(self.system)

    def select_book(self, root):
        self.index = {n.get("id"): n for doc in (self.system, self.sources.get("The Imperium", []), root)
                      if isinstance(doc, ET.Element) for n in doc.iter() if n.get("id")}
        self.memo = {}
        self.book = name(root)

    def add(self, table, key, value):
        items = self.db[table]
        if key in items and items[key] != value:
            key += "-" + blake2s(repr(value).encode(), digest_size=7).hexdigest()
        items[key] = value
        return key

    def parts(self, row):
        target = self.index.get(row.get("targetId"))
        return (target, row) if target is not None else (row,)

    def reference(self, parts):
        pub = next((self.index.get(n.get("publicationId")) for n in reversed(parts) if n.get("publicationId")), None)
        title = (pub.get("shortName") or name(pub)) if pub is not None else self.book
        page = next((n.get("page") for n in reversed(parts) if n.get("page")), "")
        return title + (" · p. " + page if page else "")

    def info(self, el, seen=frozenset()):
        parts = self.parts(el)
        base = parts[0]
        key = base.get("id")
        if key in seen:
            return
        if base.tag == "infoGroup":
            for row in entries(base, "profiles", "rules", "infoLinks", "infoGroups"):
                yield from self.info(row, seen | {key})
            return
        if base.tag not in ("profile", "rule"):
            return
        label = name(base) or name(el)
        source = self.reference(parts)
        typ = base.get("typeName")
        chars = {name(e): (e.text or "").strip() for e in entries(base, "characteristics")}
        text = (base.findtext("description") or chars.get("Description", "")).strip()
        if base.tag == "rule" or (typ == "Abilities" and text):
            yield "rules", self.add("rules", key, dict(name=label, text=text, source=source))
        elif typ and chars:
            yield "profiles", self.add("profiles", key, dict(name=label, type=typ, stats=chars, source=source))

    def register_shared(self, root):
        for row in entries(root, "sharedProfiles", "sharedRules", "sharedInfoGroups"):
            list(self.info(row))

    def node(self, el, role="", path=frozenset(), parent_max=1, default=None):
        key = el.get("id")
        parts = self.parts(el)
        target = parts[0]
        tags = {key, target.get("id")}
        if tags & path:
            return
        preferred = default in tags
        cache = (key, role, parent_max, preferred)
        if cache in self.memo:
            return self.memo[cache]
        homebrew, ia = flags(parts)
        label = name(el) or name(target)
        label = {"Vanguard Obyron": "Vargard Obyron", "Lelith Hasperax": "Lelith Hesperax",
                 "Brother Champion": "Brotherhood Champion"}.get(label, label)
        if label == "Bran Redmaw":
            ia = True
        if (homebrew and label != "Pyrovore Brood") or not label or label in {
            "Custom Content", "Impulsor", "Gladiator", "Repulsor", "Khorne Lord of Skulls",
            "Exocrine Brood", "Maleceptor Brood",
        }:
            return
        typ = target.get("type")
        kind = "unit" if role else "group" if target.tag == "selectionEntryGroup" else (
            typ if typ in {"model", "unit"} else "item")
        lo, hi = bounds(parts, kind, parent_max)
        # These three entries put the limit on the wrong XML element.
        if kind == "model" and label == "Sanguinary Guard":
            lo = hi = 5
        if kind == "model" and label == "Piranha":
            lo, hi = 1, 5
        if kind == "model" and label == "Sky-slasher Swarm":
            lo, hi = 3, 9
        if kind == "group" and label.lower().strip(":") == "dedicated transport":
            hi = 1
        if kind == "group" and "two with ten models" in label:
            hi = 2
        cost = 0
        per_model = False
        children, profiles, rules = [], [], []
        selected = target.get("defaultSelectionEntryId") if lo else None
        for row in parts:
            for c in entries(row, "costs"):
                if c.get("typeId") == POINTS:
                    cost = number(c.get("value"))
            for mod in entries(row, "modifiers"):
                if mod.get("field") != POINTS or mod.find("conditions") is not None or mod.find("conditionGroups") is not None:
                    continue
                value = number(mod.get("value"))
                repeat = mod.find("repeats/repeat")
                if repeat is not None:
                    # Guard squadron upgrades enumerate the eligible vehicle IDs.
                    if repeat.get("childId") != "model" and not (
                            self.book == "Imperial Guard" and label.endswith("(whole squadron)")):
                        continue
                    per_model = True
                if mod.get("type") == "set":
                    cost = value
                elif mod.get("type") == "increment":
                    cost += value
            for obj in entries(row, "profiles", "rules", "infoLinks", "infoGroups"):
                for table, ident in self.info(obj):
                    (rules if table == "rules" else profiles).append(ident)
            for child in entries(row, "selectionEntries", "selectionEntryGroups", "entryLinks"):
                cid = self.node(child, path=path | tags, parent_max=hi if kind == "group" else 1, default=selected)
                if cid and cid not in children:
                    children.append(cid)
        nodes = self.db["nodes"]
        if role and (label == "Daemonic Heralds" or
                     label == "Ordnance Battery" and self.book == "Death Korps of Krieg"):
            # The selection limit belongs to the combined squad, not each child.
            if label == "Daemonic Heralds":
                children.sort(key=lambda uid: nodes[uid].get("cost", 0))
            group = dict(kind="group", name="Composition", min=1,
                         max=2 if label == "Daemonic Heralds" else 1, children=children)
            children = [self.add("nodes", key + "-composition", group)]
        if role and label == "Canis Wolfborn":
            profiles.extend(pid for pid, p in self.db["profiles"].items()
                            if p["type"] == "Unit" and p["name"] == label)
        if kind == "group":
            # Each repeated gun occupies one slot. Some catalogues only
            # encode the limit on the whole loadout, not its members.
            if lo > 1 and label in {"Missiles", "Loadout"}:
                for i, uid in enumerate(children):
                    c = nodes[uid]
                    if c["name"] in {"Dark Lance", "Disintegrator Cannons", "Scything Talons",
                                      "Monoscythe Missiles", "Necrotoxin Missile", "Shatterfield Missile"}:
                        children[i] = self.add("nodes", uid, dict(c, max=hi))
            if self.book == "Space Wolves" and label == "Loadout" and lo == 2:
                for i, uid in enumerate(children):
                    c = nodes[uid]
                    if c["name"] in {"Plasma Pistol", "Bolt Pistol", "Close Combat Weapon"}:
                        children[i] = self.add("nodes", uid, dict(c, default=int(c["name"] != "Plasma Pistol")))
            if self.book == "Tau Empire" and label.startswith("Each battlesuit must select three"):
                for i, uid in enumerate(children):
                    c = nodes[uid]
                    ids = [self.add("nodes", oid, dict(nodes[oid], default=1))
                           if nodes[oid]["name"] in {"Plasma Rifle", "Missile Pod", "Multi-tracker"}
                           else oid for oid in c.get("children", [])]
                    children[i] = self.add("nodes", uid, dict(c, children=ids))
        if kind == "group" and not children:
            return
        if kind == "group":
            # Put the default weapon or basic trooper before character and gunner variants.
            def order(uid):
                n = nodes[uid]
                return (not n.get("default"), n["kind"] == "group", not n.get("min"),
                        n["kind"] == "model" and n.get("max", 1) < lo,
                        n.get("cost", 0), n.get("max", 1) < hi)
            children.sort(key=order)
        else:
            children.sort(key=lambda c: 0 if nodes[c]["kind"] in {"model", "unit"} else 1)
        if not role and kind == "item" and any(self.db["profiles"][p]["type"] in STATS for p in profiles):
            kind = "model"
        initial = max(1, lo) if preferred and kind != "group" else None
        if key == "f3c8-7936-4e86-fa82":
            initial = 3  # No Terminator Champion in the starting squad.
        if self.book == "Imperial Guard" and label in (
                "Company Commander", "Lord Castellan Creed", "Colonel 'Iron Hand' Straken", "Guardsman Marbo"):
            # The officers stay with their squads. Creed uses his own order
            # allowance and Straken's combat benefits rely on his aura.
            omit = {"Independent Character"}
            if label == "Lord Castellan Creed":
                omit.add("Senior Officer")
            if label == "Colonel 'Iron Hand' Straken":
                omit.update(("Counter-Attack", "Furious Charge"))
            rules = [rid for rid in rules if self.db["rules"][rid]["name"] not in omit]
        data = clean(name=label, kind=kind, role=role, min=lo, max=hi if hi != 1 else None,
                     default=initial,
                     cost=cost, perModel=per_model, children=children,
                     rules=list(dict.fromkeys(rules)), profiles=list(dict.fromkeys(profiles)),
                     source=self.reference(parts) if role else None, expansion=ia and bool(role))
        uid = self.add("nodes", key, data)
        self.memo[cache] = uid
        return uid

    def read(self):
        for title, book in self.sources.items():
            expansion = title.startswith(("Imperial Guard ", "Death Korps of Krieg"))
            if title not in IMPERIUM | CHAOS | XENOS and not expansion:
                continue
            self.select_book(book)
            self.register_shared(book)
            units = {}
            for entry in entries(book, "selectionEntries", "entryLinks"):
                categories = [c for row in reversed(self.parts(entry)) for c in entries(row, "categoryLinks")]
                role = next((name(c) for c in categories if c.get("primary") == "true"), "")
                if role in ("Configuration", "Super-Heavy", "Apocalypse"):
                    continue
                role = role or OTHER_ROLES.get(name(entry), "HQ")
                label = name(entry)
                if label in units and entry.get("hidden") == "true":
                    continue
                uid = self.node(entry, role=role)
                if uid:
                    units[label] = uid
            if title == "Imperial Guard" and "Company Command Squad" in units:
                nodes = self.db["nodes"]
                armour = next((pid for pid, p in self.db["profiles"].items()
                               if p["name"] == "Carapace Armour" and p.get("source") == title), None)
                for cid in nodes[units["Company Command Squad"]].get("children", []):
                    if armour and nodes[cid]["name"] == "Nork Deddog":
                        for item in nodes[cid].get("children", []):
                            if nodes[item]["name"] == "Flak Armour":
                                nodes[item].update(name="Carapace Armour", profiles=[armour])
            side = "Chaos" if title in CHAOS else "Xenos" if title in XENOS else "Imperium"
            self.db["factions"].append(dict(id=book.get("id"), name=title, side=side,
                                            units=list(units.values()), expansion=expansion))
        return self.db


def build(folder: Path):
    return Reader(folder).read()
