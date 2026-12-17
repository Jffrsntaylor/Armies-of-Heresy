"""Compile local BattleScribe Horus Heresy (2022) XML into a roster graph.

This is a catalogue reader, not a full BattleScribe constraint solver. Static
legion, parent and category conditions are evaluated at import. Conditions
depending on later roster choices are necessarily approximate.
"""

from collections import defaultdict
from hashlib import blake2s
from pathlib import Path
import re
from xml.etree import ElementTree as ET


POINTS = "d2ee-04cb-5f8a-2642"
SIDES = {"d0b6-712f-0b12-a308": "Loyalist", "f9c0-0c5a-3e24-58c7": "Traitor"}
LOYALISTS = {
    "Blood Angels", "Dark Angels", "Imperial Fists", "Iron Hands", "Raven Guard",
    "Salamanders", "Space Wolves", "Ultramarines", "White Scars",
    "Custodes", "Sisters of Silence", "Solar Auxilia",
}
ROLES = {
    "HQ", "Elites", "Troops", "Fast Attack", "Heavy Support", "Lords of War",
    "Primarch", "Fortification",
}


def children(element, *tags):
    for tag in tags:
        yield from element.iterfind(f"{tag}/*")


def entries(element):
    return children(element, "selectionEntries", "selectionEntryGroups", "entryLinks")


def title(element):
    return re.sub(r"^\d+(?:\.\d+)?\)\s*", "", element.get("name", "")).strip(" :")


def number(value):
    n = float(value)
    return int(n) if n.is_integer() else n


def compact(**fields):
    return {k: v for k, v in fields.items() if v}



class Catalogue:
    def __init__(self, folder):
        self.data = {"factions": [], "nodes": {}, "rules": {}, "profiles": {}}
        self.ids = {}
        self.catalogues = []
        self.system = None
        self.rule_names = {}
        self.aliases = defaultdict(set)
        self.faction_ids = set()
        self.link_costs = {}

        for path in sorted(Path(folder).glob("*")):
            if path.suffix not in (".cat", ".gst"):
                continue
            book = ET.parse(path).getroot()
            for el in book.iter():
                el.tag = el.tag.rsplit("}", 1)[-1]
                if "id" in el.attrib:
                    self.ids[el.get("id")] = el
                if el.tag == "rule":
                    self.rule_names.setdefault(title(el), el.get("id"))
                if el.tag == "categoryEntry":
                    self.aliases[title(el)].add(el.get("id"))
            for link in book.findall("entryLinks/entryLink"):
                for c in children(link, "costs"):
                    if link.get("hidden") != "true" and c.get("typeId") == POINTS:
                        self.link_costs[link.get("targetId")] = c.get("value")
            if book.tag == "gameSystem":
                self.system = book
            elif book.get("library") != "true":
                self.catalogues.append(book)

        if self.system is None or not self.catalogues:
            raise ValueError("Missing Heresy game system or army catalogues")
        self.force = set()
        self.relevant = {
            cond.get("childId")
            for book in self.ids.values() if book.tag in {"catalogue", "gameSystem"}
            for cond in book.iter("condition")
            if cond.get("type") in ("instanceOf", "notInstanceOf")
        }
        for book in self.catalogues:
            for el in entries(book):
                if self.role(el) == "Allegiance":
                    self.faction_ids.add(el.get("targetId", el.get("id")))
        for el in self.ids.values():
            if el.tag in {"profile", "rule"}:
                self.reference(el, {})

    def parts(self, el):
        """A linked entry inherits the target and may add or override details."""
        if el.get("targetId") in self.ids:
            return self.ids[el.get("targetId")], el
        return (el,)

    def role(self, el):
        for part in reversed(self.parts(el)):
            for cat in children(part, "categoryLinks"):
                if cat.get("primary") == "true":
                    return title(cat)
        return ""

    def source(self, el):
        book = self.ids.get(el.get("publicationId"))
        if book is None:
            return None
        label = book.get("shortName") or title(book)
        if el.get("page"):
            label += " · p. " + el.get("page")
        return label

    def match(self, cond, ancestors):
        key, op = cond.get("childId"), cond.get("type")
        if op in ("instanceOf", "notInstanceOf"):
            return (key in ancestors) == (op == "instanceOf")
        count = int(key in self.force or key in ancestors)
        target = number(cond.get("value", "0"))
        if op == "equalTo":
            return count == target
        if op == "atLeast":
            return count >= target
        if op == "atMost":
            return count <= target
        if op == "greaterThan":
            return count > target
        if op == "lessThan":
            return count < target
        return False

    def active(self, mod, ancestors):
        agg = any if mod.get("type") == "or" else all
        return agg(
            self.match(c, ancestors) if c.tag == "condition" else self.active(c, ancestors)
            for c in children(mod, "conditions", "conditionGroups")
        )

    def modifiers(self, el, ancestors):
        for section in children(el, "modifierGroups"):
            if self.active(section, ancestors):
                yield from self.modifiers(section, ancestors)
        for mod in children(el, "modifiers"):
            if mod.get("field") != "category" and self.active(mod, ancestors):
                yield mod

    def fields(self, parts, ancestors, options=False):
        """Resolve conditional visibility, defaults, price and profile changes."""
        attrs = {}
        hidden = False
        for part in parts:
            if part.get("hidden") == "true":
                hidden = True
            for c in children(part, "constraints"):
                attrs[c.get("id")] = c.get("value")
            for c in children(part, "costs"):
                attrs[c.get("typeId")] = c.get("value")
            for m in self.modifiers(part, ancestors):
                field, value, op = m.get("field"), m.get("value"), m.get("type")
                if field == "hidden":
                    # Leave options that depend on other equipment accessible.
                    if options and value == "true" and any(
                        c.get("scope") not in {"force", "roster", "ancestor"}
                        for c in m.iter("condition")
                    ) and (any(c.get("scope") == "parent" for c in m.iter("condition"))
                           or not any(c.get("childId") in self.faction_ids for c in m.iter("condition"))):
                        continue
                    hidden = value == "true"
                elif field == POINTS and m.find("repeats/repeat") is not None:
                    # E.g. one price for the sergeant plus a repeat per other
                    # squad member, or simply a repeat per model.
                    attrs[POINTS] = value
                    attrs["perModel"] = True
                elif op == "set":
                    if options and value == "0" and title(part) == "Rites of War":
                        # Availability is gated by a separate HQ selection.
                        continue
                    attrs[field] = value
                elif op in ("increment", "decrement") and m.find("repeats") is None:
                    try:
                        attrs[field] = number(attrs.get(field, 0)) + number(value) * (1 if op == "increment" else -1)
                    except ValueError:
                        continue
                elif op == "append":
                    attrs[field] = value if field not in attrs else str(attrs[field]) + " " + value
                    attrs["append:" + field] = True
        attrs["hidden"] = hidden
        return attrs

    def intern(self, table, key, value):
        """Share identical variants, keeping stable source IDs where possible."""
        store = self.data[table]
        if key in store and store[key] != value:
            # Conditional variants use a deterministic suffix, independent of
            # Python's hash seed. Upstream aliases can reuse the same ID.
            key += "-" + blake2s(repr(value).encode(), digest_size=6).hexdigest()
        store[key] = value
        return key

    def reference(self, el, fields):
        name = fields.get("name", title(el))
        if fields.get("append:name"):
            name = f"{title(el)} {name}"
        item = compact(name=name, source=self.source(el))
        if el.tag == "rule":
            item["text"] = (el.findtext("description") or "").strip()
            return self.intern("rules", el.get("id"), item)
        item["type"] = el.get("typeName", "Profile")
        stats = {}
        for ch in children(el, "characteristics"):
            field = ch.get("typeId")
            base = (ch.text or "").strip()
            value = fields.get(field, base)
            if fields.get("append:" + field):
                value = f"{base} {value}"
            if isinstance(value, (float, int)) and base.isnumeric():
                value += int(base)
            stats[title(ch)] = str(value)
        item["stats"] = stats
        if item["type"] in {"Unit", "Vehicle", "Knights and Titans"}:
            # Simple profile changes driven by a selected piece of equipment.
            labels = {c.get("typeId"): title(c) for c in children(el, "characteristics")}
            for mod in children(el, "modifiers"):
                conditions = list(children(mod, "conditions"))
                if (len(conditions) != 1 or mod.find("conditionGroups") is not None
                        or mod.get("field") not in labels or mod.find("repeats") is not None):
                    continue
                c = conditions[0]
                if c.get("scope") in {"force", "roster"}:
                    continue
                if (c.get("type"), c.get("value")) in {("equalTo", "1"), ("greaterThan", "0"), ("atLeast", "1")}:
                    item.setdefault("changes", []).append([
                        c.get("childId"), labels[mod.get("field")], mod.get("type"), mod.get("value")
                    ])
        return self.intern("profiles", el.get("id"), item)

    def info(self, el, ancestors, rules, profiles):
        for ref in children(el, "rules", "profiles", "infoLinks", "infoGroups"):
            parts = self.parts(ref)
            target = parts[0]
            attrs = self.fields(parts, ancestors)
            if attrs["hidden"]:
                continue
            if target.tag in {"profile", "rule"}:
                collection = profiles if target.tag == "profile" else rules
                collection.append(self.reference(target, attrs))
            elif target.tag == "infoGroup" and target.get("id") not in ancestors:
                self.info(target, ancestors | {target.get("id")}, rules, profiles)

    def faction(self, book):
        key = book.get("id")
        legion = title(book).startswith("LA - ")
        name = title(book).split(": ")[-1] if legion else title(book).split(" - ")[-1]
        side = "Loyalist" if name in LOYALISTS else "Traitor" if legion or "Daemon" in name else None
        self.force = {key}
        self.cache = {}
        self.legion_rule = None
        for marker in entries(book):
            if self.role(marker) != "Allegiance":
                continue
            marker_id = marker.get("targetId", marker.get("id"))
            self.force.update((marker_id, marker.get("id")))
            if legion:
                for el in self.ids.values():
                    if el.tag == "selectionEntry" and title(el).endswith(": " + name):
                        self.force.add(el.get("id"))
                self.legion_rule = self.rule_names.get("Legiones Astartes (" + name + ")")

        # Prefer the ordinary role to an alternate role unlocked by a rite.
        # Keep unique hidden/legacy units in the catalogue for manual lists.
        roots = {}
        for source in (book, *self.libraries(book), self.system):
            for el in entries(source):
                role = self.role(el)
                if role not in ROLES:
                    if role == "Allegiance":
                        if source is not book or not any(
                            list(entries(part)) for part in self.parts(el)
                        ):
                            continue
                    elif role not in {"Rite of War", "Blackshield Oaths", "Provenances of War",
                                      "Ætheric Dominion (Whole Army)", "The Rewards Of Treachery"}:
                        continue
                    role = "Army Options"
                candidate = title(el)
                if "verification issues" in candidate.casefold():
                    continue
                if candidate not in roots or (
                    roots[candidate][0].get("hidden") == "true" and el.get("hidden") != "true"
                ):
                    roots[candidate] = (el, role)

        units = []
        for el, role in roots.values():
            unit_id = self.node(el, frozenset(), role=role)
            if unit_id:
                units.append(unit_id)
        self.data["factions"].append(compact(id=key, name=name, units=units, side=side,
                                             group="Legiones Astartes" if legion else "Other armies"))

    def libraries(self, book):
        for link in children(book, "catalogueLinks"):
            target = self.ids[link.get("targetId")]
            if target.get("library") == "true" and link.get("importRootEntries") == "true":
                yield target

    def allegiance(self, parts, rules):
        for rule_id in rules:
            name = self.data["rules"][rule_id]["name"]
            if name in SIDES.values():
                return name
        for part in parts:
            for mod in children(part, "modifiers"):
                if mod.get("field") != "hidden":
                    continue
                for cond in mod.iter("condition"):
                    side = SIDES.get(cond.get("childId"))
                    if side:
                        wanted = cond.get("value") != "0" or cond.get("type") == "greaterThan"
                        if wanted == (mod.get("value") == "false"):
                            return side
                        return "Traitor" if side == "Loyalist" else "Loyalist"
        return None

    def node(self, el, ancestors, role=None, limit=1):
        parts = self.parts(el)
        target = parts[0]
        key = el.get("id")
        if target.get("id") in ancestors:
            return None
        cache_key = key, ancestors & self.relevant, role, limit
        if cache_key in self.cache:
            return self.cache[cache_key]
        attrs = self.fields(parts, ancestors, options=True)
        if not role and attrs["hidden"]:
            return None
        kind = "unit" if role else "group" if target.tag == "selectionEntryGroup" else target.get("type")
        if kind not in ("unit", "group", "model"):
            kind = "item"
        name = title(el)
        low, high = 0, None
        default = attrs.get("defaultSelectionEntryId", target.get("defaultSelectionEntryId"))
        group = kind == "group"
        tags = {key, target.get("id")}
        for part in parts:
            for cat in children(part, "categoryLinks"):
                tags.add(cat.get("targetId"))
            for c in children(part, "constraints"):
                if role or c.get("scope") != "parent" or c.get("field") != "selections":
                    continue
                value = number(attrs[c.get("id")])
                if c.get("type") == "min":
                    low = max(low, value)
                elif value >= 0:
                    high = value if high is None else min(high, value)
        if high is None:
            high = 999 if group else limit if limit < 999 or kind == "model" else 1
        if group and name == "Lorgar Choice" and high == 1:
            low = 1
        high = max(high, low)
        if high == 0:
            return None
        ancestry = ancestors | tags
        rules, profiles, child_ids = [], [], []
        if role and self.legion_rule and "11f2-472f-c1d1-9ae9" in tags:
            rules.append(self.legion_rule)
        for part in parts:
            self.info(part, ancestry, rules, profiles)
            for category in children(part, "categoryLinks"):
                cat_name = title(category)
                if cat_name.endswith(("Sub-type", "Unit Type")) or cat_name in {"Character", "Independent Character"}:
                    rule_id = self.rule_names.get(cat_name.removesuffix(" Unit Type"))
                    if rule_id:
                        rules.append(rule_id)
            for child in entries(part):
                child_id = self.node(child, ancestry, limit=high if group else 1)
                if child_id and child_id not in child_ids:
                    if child.get("id") == default or child.get("targetId") == default and default:
                        child_ids.insert(0, child_id)
                    else:
                        child_ids.append(child_id)
        if group and not child_ids:
            return None
        if group:
            # A Warder starts with the full default kit, then can trade one.
            initial = high if name == "Default Options" and low == 2 and high == 3 else low
            child_ids = self.distribute(child_ids, initial, name)
        else:
            child_ids.sort(key=self.priority)
        cost = number(attrs.get(POINTS, "0"))
        if role and not cost and name == "Warsmith Dominus":
            # Alpha Legion's alias omits the price on the original army link.
            cost = number(self.link_costs.get(target.get("id"), "0"))
        if role and not (child_ids or profiles or rules or cost):
            return None
        node = compact(name=name, role=role, kind=kind, cost=cost, min=low, target=el.get("targetId"),
                       max=high if high != 1 else None, children=child_ids,
                       profiles=list(dict.fromkeys(profiles)), rules=list(dict.fromkeys(rules)),
                       side=self.allegiance(parts, rules) if role else None,
                       source=self.source(el) or self.source(target), perModel=attrs.get("perModel"))
        node_id = self.intern("nodes", key, node)
        self.cache[cache_key] = node_id
        return node_id

    def priority(self, node_id):
        node = self.data["nodes"][node_id]
        if node["kind"] in ("unit", "model"):
            return 0
        if node["kind"] == "group":
            if any(self.data["nodes"][c]["kind"] == "model" for c in node["children"]):
                return 0
            return 1
        return 2

    def distribute(self, ids, low, group_name):
        """Assign explicit defaults while leaving weapon swaps editable."""
        nodes = self.data["nodes"]
        chosen = [nodes[k].get("min", 0) for k in ids]
        available = max(0, low - sum(chosen))
        # The source sometimes identifies just one half of a compulsory pair,
        # e.g. a bolt pistol and chainsword. Prefer the named free option.
        order = sorted(range(1, len(ids)), key=lambda i: (
            nodes[ids[i]].get("cost", 0), nodes[ids[i]]["name"] not in group_name
        ))
        for i in [0, *order]:
            key = ids[i]
            child = nodes[key]
            if child["kind"] == "group":
                continue
            if available:
                count = min(available, max(0, child.get("max", 1) - chosen[i]))
                available -= count
                chosen[i] += count
            if chosen[i] > child.get("min", 0):
                ids[i] = self.intern("nodes", key, dict(child, default=chosen[i]))
        return ids


def build(folder: Path) -> dict:
    compiler = Catalogue(folder)
    for book in compiler.catalogues:
        compiler.faction(book)
    compiler.data["factions"].sort(key=lambda f: (f["group"], f["name"]))
    return compiler.data
