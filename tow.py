"""Import New Recruit's Old World JSON catalogues into the roster graph.

The graph has one root per army list entry. A model's children cost points for
each copy of that model. A command upgrade that replaces a model stays at the
unit level, so buying a champion does not increase the size of the regiment.
"""

import json
from collections import defaultdict
from hashlib import blake2s
from pathlib import Path


ORDER = {"Dwarfen Mountain Holds", "Grand Cathay", "High Elf Realms",
         "Kingdom of Bretonnia", "Lizardmen", "The Empire of Man", "Wood Elf Realms"}
NEUTRAL = {"Realms of Man", "Ogre Kingdoms", "Tomb Kings of Khemri"}


def _unique(values):
    return list(dict.fromkeys(values))


def _store(table, key, row):
    """A linked profile may be locally modified. Keep both versions."""
    key = str(key)
    if key in table and table[key] != row:
        payload = json.dumps(row, sort_keys=True, ensure_ascii=False).encode()
        key += "-" + blake2s(payload, digest_size=8).hexdigest()
    table[key] = row
    return key


def _index(row):
    """Only catalogue content is linkable. Conditions also have IDs."""
    for key in ("sharedSelectionEntries", "sharedSelectionEntryGroups", "sharedInfoGroups",
                "sharedProfiles", "sharedRules", "selectionEntries", "selectionEntryGroups",
                "infoGroups", "profiles", "rules"):
        for child in row.get(key, ()):
            yield child
            yield from _index(child)


def _tags(records):
    return {x["id"] for x in records} | {
        link["targetId"] for x in records for link in x.get("categoryLinks", ())
    }


def _condition(c, context):
    # An indeterminate value means a decision needs the completed army list.
    if c.get("type") not in ("instanceOf", "notInstanceOf"):
        return None
    tags = context.get(c.get("scope"))
    if tags is None:
        return None
    return (c["childId"] in tags) == (c["type"] == "instanceOf")


def _matches(data, context):
    result = [_condition(c, context) for c in data.get("conditions", ())]
    result.extend(_matches(c, context) for c in data.get("conditionGroups", ()))
    if data.get("type") == "or":
        return True if True in result else (None if None in result else False)
    return False if False in result else (None if None in result else True)


def _visible(record, context, *, options=False):
    """Keep conditional purchases available, but omit inactive profile variants."""
    visible = not record.get("hidden")
    for mod in record.get("modifiers", ()):
        if mod["field"] != "hidden" or mod["type"] != "set":
            continue
        active = _matches(mod, context)
        if active is True or (active is None and options and not mod["value"]):
            visible = not mod["value"]
    return visible


def _alter(value, mod):
    other = mod.get("value")
    op = mod["type"]
    if op == "set":
        return other
    if op == "append":
        return f"{value} {other}".strip()
    if op in ("increment", "decrement"):
        try:
            return int(value) + int(other) * (1 if op == "increment" else -1)
        except (ValueError, TypeError):
            pass
    return value


def _bounds(records, kind, context):
    low, high = 0, None
    for r in records:
        for c in r.get("constraints", ()):
            if c["scope"] != "parent" or c["field"] != "selections":
                continue
            n = int(c["value"])
            for m in r.get("modifiers", ()):
                if m["field"] == c["id"] and not m.get("repeats") and _matches(m, context):
                    n = _alter(n, m)
            if c["type"] == "min":
                low = max(n, low)
            elif c["type"] == "max" and n > 0:
                high = min(n, high or n)
    if high is None:
        high = 999 if kind in ("model", "group") else 1
    return low, max(low, high)


def _cost(records, context):
    points = 0
    per_model = False
    for r in records:
        for c in r.get("costs", ()):
            if c["typeId"] == "points":
                points = c["value"]
        for m in r.get("modifiers", ()):
            if m["field"] != "points" or not _matches(m, context):
                continue
            repeats = m.get("repeats")
            if repeats:
                if repeats[0].get("childId") != "model":
                    continue
                per_model = True
            points = _alter(points, m)
    return points, per_model


class _Catalogue:
    def __init__(self, folder):
        self.books = {}
        self.entries = defaultdict(dict)
        self.publications = {}
        self.profiles = {}
        self.rules = {}
        self.nodes = {}
        for path in sorted(Path(folder).glob("*.json")):
            wrapper = json.loads(path.read_text(encoding="utf-8-sig"))
            book = wrapper.get("catalogue") or wrapper.get("gameSystem")
            if not book:
                continue
            self.books[book["id"]] = book
            self.publications.update({p["id"]: p["name"] for p in book.get("publications", ())})
            for row in _index(book):
                self.entries[row["id"]][book["id"]] = row
        if not self.books:
            raise ValueError("No Old World catalogues in " + str(folder))

    def _lookup(self, book, row):
        # Renegade lists can reuse IDs from their parent army. Resolve the
        # local definition first, then imported catalogues and system entries.
        choices = self.entries[row["targetId"]]
        if book["id"] in choices:
            return book, choices[book["id"]]
        for link in book.get("catalogueLinks", ()):
            target = link["targetId"]
            if target in choices:
                return self.books[target], choices[target]
        if not choices:
            raise ValueError(f"Unresolved link {row['targetId']} in {book['name']}")
        key = next(iter(choices))
        return self.books[key], choices[key]

    def _reference(self, book, row):
        title = self.publications.get(row.get("publicationId"), book["name"])
        page = row.get("page")
        return f"{title}, p. {page}" if page else title

    def _profile(self, book, record, context, link=None):
        name = record["name"]
        kind = record.get("typeName", "Special Rule")
        fields = {s["typeId"]: s["name"] for s in record.get("characteristics", ())}
        values = {s["name"]: s.get("$text", "") for s in record.get("characteristics", ())}
        for r in (record, link or {}):
            for m in r.get("modifiers", ()):
                if not _matches(m, context):
                    continue
                if m["field"] == "name":
                    name = _alter(name, m)
                elif m["field"] in fields:
                    field = fields[m["field"]]
                    values[field] = _alter(values[field], m)
        info = {"name": name.strip(), "source": self._reference(book, record)}
        if kind == "Special Rule":
            info["text"] = (record.get("description") or values.get("Description") or "").strip()
            if not info["text"]:
                return None
            return "rules", _store(self.rules, record["id"], info)
        info["type"] = kind
        info["stats"] = {k: str(v).strip() for k, v in values.items() if v is not None}
        return "profiles", _store(self.profiles, record["id"], info)

    def _info(self, book, row, context):
        for field in ("rules", "profiles"):
            for r in row.get(field, ()):
                if _visible(r, context):
                    yield self._profile(book, r, context)
        for group in row.get("infoGroups", ()):
            if _visible(group, context):
                yield from self._info(book, group, context)
        for link in row.get("infoLinks", ()):
            if not _visible(link, context):
                continue
            target_book, target = self._lookup(book, link)
            if link["type"] == "infoGroup":
                yield from self._info(target_book, target, context)
            else:
                yield self._profile(target_book, target, context, link)

    def _node(self, book, row, parent, *, root=False, mounted=False, default=None):
        parts = [(book, row)]
        if "targetId" in row:
            parts.insert(0, self._lookup(book, row))
        records = [r for _, r in parts]
        base = records[0]
        typ = base.get("type")
        if root:
            if typ != "unit":
                return None
            kind = "unit"
        elif not typ:
            kind = "group"
        elif typ == "model" and not mounted:
            kind = "model"
        else:
            kind = "item"
        tags = _tags(records)
        context = {**parent, "self": tags}
        if root:
            context["root-entry"] = tags
        low, high = _bounds(records, kind, context)
        if not low and not all(_visible(r, context, options=True) for r in records):
            return None
        name = base["name"]
        for r in records:
            for m in r.get("modifiers", ()):
                if m["field"] == "name" and _matches(m, context):
                    name = _alter(name, m)
        node = {"name": name.strip(), "kind": kind}
        if root:
            node["role"] = next((cat["name"] for r in reversed(records)
                                 for cat in r.get("categoryLinks", ()) if cat.get("primary")), "Other")
            node["source"] = self._reference(*parts[0])
        else:
            if low:
                node["min"] = low
            if high != 1:
                node["max"] = high
            if default in tags:
                node["default"] = max(low, 1)
            elif kind == "model" and row.get("defaultAmount", 0) > low:
                node["default"] = min(high, int(row["defaultAmount"]))
        points, per_model = _cost(records, context)
        if points:
            node["cost"] = points
            if per_model and not mounted:
                node["perModel"] = True

        # Some weapon prices change when the regiment gives up its shields.
        for r in records:
            for m in r.get("modifiers", ()):
                if m["field"] != "points" or m["type"] != "set" or len(m.get("conditions", [])) != 1:
                    continue
                c = m["conditions"][0]
                if (c["type"], c["value"]) not in (("lessThan", 1), ("atMost", 0)):
                    continue
                if c["childId"] in {"6192-f9f1-5d53-2042", "cdab-271c-75cc-cf2c"}:
                    node["without"] = ["Shield", m["value"]]
        child_context = {**context, "ancestor": context["ancestor"] | tags}
        if kind != "group":
            child_context["parent"] = tags
        children = []
        for owner, r in parts:
            for info in self._info(owner, r, child_context):
                if info:
                    node.setdefault(info[0], []).append(info[1])
            choices = [x for k in ("selectionEntries", "entryLinks", "selectionEntryGroups")
                       for x in r.get(k, ())]
            for x in sorted(choices, key=lambda v: v.get("sortIndex", 1000)):
                key = self._node(owner, x, child_context, mounted=mounted or kind == "model",
                                 default=r.get("defaultSelectionEntryId") if low else None)
                if key:
                    children.append(key)
        if kind == "group" and not children:
            return None
        if children:
            node["children"] = _unique(children)
        for field in ("profiles", "rules"):
            if field in node:
                node[field] = _unique(node[field])
        # A few entries omit an info link but provide the matching profile
        # under the same model name in the owning book.
        if kind == "model" and not any(self.profiles[p]["type"] == "Model" for p in node.get("profiles", ())):
            owner = parts[0][0]
            for p in owner.get("sharedProfiles", ()):
                if p.get("typeName") == "Model" and p["name"] == name:
                    node.setdefault("profiles", []).append(self._profile(owner, p, context)[1])
                    break
        return _store(self.nodes, row["id"], node)

    def _faction(self, book):
        name = book["name"]
        family = name.split(" - ")[0]
        side = "Order" if family in ORDER else "Neutral" if family in NEUTRAL else "Destruction"
        context = {"primary-catalogue": {book["id"]}, "ancestor": set()}
        units = []
        imports = [self.books[x["targetId"]] for x in book.get("catalogueLinks", ())
                   if x.get("importRootEntries")]
        for owner in [book, *imports]:
            for field in ("entryLinks", "selectionEntries"):
                for row in owner.get(field, ()):
                    key = self._node(owner, row, context, root=True)
                    if key and all(self.nodes[other] != self.nodes[key] for other in units):
                        units.append(key)
        return {"id": book["id"], "name": name, "group": family, "side": side, "units": _unique(units)}

    def build(self):
        # Include standalone reference entries, even if unused in a default kit.
        for book in self.books.values():
            for field in ("sharedRules", "sharedProfiles"):
                for record in book.get(field, ()):
                    self._profile(book, record, {})
        factions = [self._faction(book) for book in self.books.values() if not book.get("library")]
        factions.sort(key=lambda f: f["name"])
        return {"factions": factions, "nodes": self.nodes, "rules": self.rules, "profiles": self.profiles}


def build(folder: Path) -> dict:
    return _Catalogue(folder).build()
