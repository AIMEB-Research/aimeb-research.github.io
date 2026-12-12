#!/usr/bin/env python3
"""Cut the homepage structure drawings from published crystal structures.

Reads _data/structures.yml, obtains each coordinate file (CIF), checks its
SHA-256 and writes assets/structures/<id>.json, which
assets/js/structure-viewer.js draws in the homepage banner. Standard library
only. The same sources always give byte-identical output.

Usage (from the repository folder):
  python3 scripts/structures/build.py                  # download the sources
  python3 scripts/structures/build.py --cif-dir DIR    # use files already in DIR
  python3 scripts/structures/build.py --report         # also print a summary

How a fragment is cut
  1. The asymmetric unit is expanded with the symmetry operators in the file.
     Hydrogen atoms are dropped.
  2. A recipe (RECIPES below) names the metal nodes to keep, as fractional
     coordinates of their centres.
  3. Oxygen atoms bonded only to metals belong to the nodes and are kept with
     the metals they touch.
  4. A linker is kept whole when every metal it binds is in the fragment.
     Any other linker bound to the fragment is cut back to the group that
     binds it (the carboxylate carbon and its two oxygens), or left out
     when the recipe says so.
"""
import argparse
import hashlib
import itertools
import json
import math
import re
import sys
import tempfile
import urllib.parse
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
DATA = REPO / "_data" / "structures.yml"
OUT = REPO / "assets" / "structures"

UNIT = 0.01            # ångström per integer step in the output
MARGIN = 16.0          # ångström of crystal generated around the chosen nodes
BOND_SLACK = 0.40      # two atoms are bonded within the sum of radii plus this
METALS = ("Zn", "Cu", "Zr", "Cr")
ORDER = METALS + ("O", "N", "C")   # species order in the output
COVALENT = {"C": 0.76, "N": 0.71, "O": 0.66, "Zn": 1.22, "Cu": 1.32, "Zr": 1.75, "Cr": 1.39}

HALF = (0, 1)

# nodes:        fractional coordinates of the node centres to keep
# node_radius:  metals within this distance (Å) of a centre form the node
# linker_atoms: non-hydrogen atoms in one whole linker, checked on output
# outer:        "group" keeps the binding group of a linker that leaves the
#               fragment, "none" leaves that linker out
# up, front:    lattice directions drawn vertical and towards the viewer
# turn:         first rotation about the vertical, in degrees
# atoms:        expected size of the fragment, checked on output
RECIPES = {
    # One cubic pore: eight Zn4O clusters and the twelve linkers between them.
    "mof-5": {
        "nodes": [(0.25 + i / 2, 0.25 + j / 2, 0.25 + k / 2) for i, j, k in itertools.product(HALF, repeat=3)],
        "node_radius": 2.5, "linker_atoms": 12, "outer": "group",
        "up": (0, 0, 1), "front": (1, 0, 0), "turn": 24, "atoms": 256,
    },
    # One octahedral pocket: six paddlewheels capped by four linkers.
    "hkust-1": {
        "nodes": [(0.25, 0.25, 0), (0.25, 0, 0.25), (0, 0.25, 0.25),
                  (0.25, 0.25, 0.5), (0.25, 0.5, 0.25), (0.5, 0.25, 0.25)],
        "node_radius": 1.8, "linker_atoms": 15, "outer": "group",
        "up": (0, 0, 1), "front": (1, 0, 0), "turn": 20, "atoms": 108,
    },
    # One sodalite cage: twenty-four zinc atoms and the thirty-six rings
    # between them. Rings that point out of the cage are left out.
    "zif-8": {
        "nodes": sorted({p for a, b in itertools.product((0.25, -0.25), (0.5, -0.5))
                         for p in itertools.permutations((a, b, 0.0))}),
        "node_radius": 0.5, "linker_atoms": 6, "outer": "none",
        "up": (0, 0, 1), "front": (1, 0, 0), "turn": 18, "atoms": 240,
    },
    # One tetrahedral cage: four Zr6 clusters and the six linkers between them.
    "uio-66": {
        "nodes": [(0, 0, 0), (0.5, 0.5, 0), (0.5, 0, 0.5), (0, 0.5, 0.5)],
        "node_radius": 3.0, "linker_atoms": 12, "outer": "group",
        "up": (-1, -1, -1), "front": (1, -1, 0), "turn": 12, "atoms": 228,
    },
    # One channel: five chromium atoms from each of the four chains around it.
    "mil-53": {
        "nodes": [(x, y, 0.25 + k / 2) for x, y in ((0.25, 0.75), (0.75, 0.25), (1.25, 0.75), (0.75, 1.25))
                  for k in range(-1, 4)],
        "node_radius": 0.5, "linker_atoms": 12, "outer": "group",
        "up": (0, 1, 0), "front": (0, 0, 1), "turn": 8, "atoms": 236,
    },
}


def fail(message):
    sys.exit(f"build.py: {message}")


# ---------- input ----------

def read_metadata(path):
    """Read the list of `key: value` records in _data/structures.yml."""
    records = []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        line = raw.rstrip()
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        match = re.fullmatch(r"(- |  )([a-z0-9_]+): (.+)", line)
        if not match:
            fail(f"{path.name}:{number}: expected `key: value`")
        start, key, value = match.groups()
        if start == "- ":
            records.append({})
        if not records:
            fail(f"{path.name}:{number}: a record starts with `- `")
        if value[0] == value[-1] == '"':
            value = json.loads(value)
        records[-1][key] = value
    return records


def obtain(record, cif_dir):
    """Return the text of the coordinate file, checked against its SHA-256."""
    name = urllib.parse.unquote(record["source"].rsplit("/", 1)[1])
    path = Path(cif_dir) / name
    if not path.exists():
        url = urllib.parse.quote(record["source"], safe=":/")
        with urllib.request.urlopen(url, timeout=60) as response:
            path.write_bytes(response.read())
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != record["sha256"]:
        fail(f"{name} does not match the sha256 recorded for {record['id']}")
    return data.decode("utf-8")


def number(text):
    return float(text.split("(")[0])


def parse_operator(text):
    """Turn 'x+1/2,-y,z' into three rows of (x, y, z, constant) coefficients."""
    rows = []
    for part in text.replace(" ", "").lower().split(","):
        row = [0.0, 0.0, 0.0, 0.0]
        for sign, value, axis in re.findall(r"([+-]?)(\d+(?:\.\d+)?(?:/\d+)?)?([xyz])?", part):
            if not value and not axis:
                continue
            amount = 1.0
            if value:
                top, _, bottom = value.partition("/")
                amount = float(top) / float(bottom or 1)
            row["xyz".index(axis) if axis else 3] += -amount if sign == "-" else amount
        rows.append(row)
    if len(rows) != 3:
        fail(f"cannot read the symmetry operator {text!r}")
    return rows


def parse_cif(text):
    """Return (cell lengths and angles, symmetry operators, atom sites)."""
    lines = [line.strip() for line in text.splitlines()]
    cell = {}
    for line in lines:
        match = re.match(r"_cell_(length_[abc]|angle_(?:alpha|beta|gamma))\s+(\S+)", line)
        if match:
            cell[match.group(1)] = number(match.group(2))

    operators = []
    for index, line in enumerate(lines):
        if line.startswith("_symmetry_equiv_pos_as_xyz"):
            rest = line[len("_symmetry_equiv_pos_as_xyz"):].strip()
            following = [rest] if rest else itertools.takewhile(lambda l: l[:1] == "'", lines[index + 1:])
            operators = [parse_operator(entry.strip("'")) for entry in following]

    sites, columns, reading = [], [], False
    for line in lines:
        if line.startswith("_atom_site_"):
            columns.append(line)
            reading = True
        elif reading and line and not line.startswith(("_", "loop_", "#")):
            fields = dict(zip(columns, line.split()))
            sites.append((fields["_atom_site_type_symbol"],
                          tuple(number(fields[f"_atom_site_fract_{axis}"]) for axis in "xyz")))
        elif reading and (line.startswith(("_", "loop_")) or (not line and sites)):
            break
    if len(cell) != 6 or not operators or not sites:
        fail("the coordinate file lacks a cell, symmetry operators, or atom sites")
    return cell, operators, sites


# ---------- geometry ----------

def cell_vectors(cell):
    """Lattice vectors a, b, c in ångström, with a along x and b in the xy plane."""
    a, b, c = cell["length_a"], cell["length_b"], cell["length_c"]
    alpha, beta, gamma = (math.radians(cell[f"angle_{name}"]) for name in ("alpha", "beta", "gamma"))
    cx = c * math.cos(beta)
    cy = c * (math.cos(alpha) - math.cos(beta) * math.cos(gamma)) / math.sin(gamma)
    return ((a, 0.0, 0.0),
            (b * math.cos(gamma), b * math.sin(gamma), 0.0),
            (cx, cy, math.sqrt(c * c - cx * cx - cy * cy)))


def cartesian(vectors, fractional):
    return tuple(sum(fractional[i] * vectors[i][axis] for i in range(3)) for axis in range(3))


def dot(u, v):
    return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]


def cross(u, v):
    return (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])


def unit(v):
    length = math.sqrt(dot(v, v))
    return tuple(x / length for x in v)


def unit_cell(operators, sites):
    """Every non-hydrogen atom in one cell, as (element, fractional position)."""
    atoms = {}
    for element, position in sites:
        if element == "H":
            continue
        if element not in COVALENT:
            fail(f"no bonding radius for element {element}")
        for rows in operators:
            image = []
            for row in rows:
                value = (dot(row, position) + row[3]) % 1.0
                image.append(0.0 if value > 1 - 1e-6 else value)
            atoms[(element, tuple(round(value, 4) % 1.0 for value in image))] = tuple(image)
    return [(element, position) for (element, _), position in sorted(atoms.items())]


def crystal_block(vectors, cell_atoms, centres):
    """Atoms of the crystal within MARGIN of the box around the node centres."""
    volume = abs(dot(vectors[0], cross(vectors[1], vectors[2])))
    block = []
    ranges = []
    for axis in range(3):
        other = cross(vectors[(axis + 1) % 3], vectors[(axis + 2) % 3])
        pad = MARGIN / (volume / math.sqrt(dot(other, other)))
        ranges.append((min(c[axis] for c in centres) - pad, max(c[axis] for c in centres) + pad))
    for element, position in cell_atoms:
        shifts = [range(math.ceil(low - position[axis]), math.floor(high - position[axis]) + 1)
                  for axis, (low, high) in enumerate(ranges)]
        for shift in itertools.product(*shifts):
            block.append((element, cartesian(vectors, tuple(position[i] + shift[i] for i in range(3)))))
    return block


def find_bonds(block):
    """Neighbour lists from covalent radii. Metals are not bonded to each other."""
    size = 3.0
    grid = {}
    for index, (_, position) in enumerate(block):
        grid.setdefault(tuple(math.floor(x / size) for x in position), []).append(index)
    neighbours = [[] for _ in block]
    offsets = list(itertools.product((-1, 0, 1), repeat=3))
    for key, members in grid.items():
        for offset in offsets:
            for j in grid.get(tuple(key[i] + offset[i] for i in range(3)), ()):
                for i in members:
                    if i >= j:
                        continue
                    (ei, pi), (ej, pj) = block[i], block[j]
                    if ei in METALS and ej in METALS:
                        continue
                    distance = math.dist(pi, pj)
                    if distance < 0.5:
                        fail("two atoms coincide: the symmetry expansion left a duplicate")
                    if distance < COVALENT[ei] + COVALENT[ej] + BOND_SLACK:
                        neighbours[i].append(j)
                        neighbours[j].append(i)
    return neighbours


# ---------- fragment ----------

def cut_fragment(block, neighbours, centres, recipe):
    """Indices of the atoms kept, following the rules in the module docstring."""
    element = [e for e, _ in block]
    is_metal = [e in METALS for e in element]
    chosen = {i for i, (_, p) in enumerate(block) if is_metal[i]
              and any(math.dist(p, c) <= recipe["node_radius"] for c in centres)}
    if not chosen:
        fail("the recipe selects no metal atoms")
    keep = set(chosen)

    def metals(i):
        return [j for j in neighbours[i] if is_metal[j]]

    organic = set()
    for i in range(len(block)):
        if is_metal[i]:
            continue
        if element[i] == "O" and all(is_metal[j] for j in neighbours[i]):
            if any(j in chosen for j in neighbours[i]):
                keep.add(i)            # oxide or hydroxide of a node
        else:
            organic.add(i)

    seen = set()
    for start in sorted(organic):
        if start in seen:
            continue
        linker, stack = [], [start]
        seen.add(start)
        while stack:
            i = stack.pop()
            linker.append(i)
            for j in neighbours[i]:
                if j in organic and j not in seen:
                    seen.add(j)
                    stack.append(j)

        groups = {}                    # binding group -> atoms that bind metals
        for i in linker:
            if metals(i):
                carbon = [j for j in neighbours[i] if element[j] == "C"]
                key = carbon[0] if element[i] == "O" and carbon else i
                groups.setdefault(key, []).append(i)
        bound = {key: donors for key, donors in groups.items()
                 if any(m in chosen for d in donors for m in metals(d))}
        if not bound:
            continue
        whole = all(m in chosen for donors in groups.values() for d in donors for m in metals(d))
        if whole:
            if len(linker) != recipe["linker_atoms"]:
                fail(f"a linker has {len(linker)} atoms, expected {recipe['linker_atoms']}")
            keep.update(linker)
        elif recipe["outer"] == "group":
            for key in bound:
                keep.add(key)
                if element[key] == "C":
                    keep.update(j for j in neighbours[key] if element[j] == "O")
    return sorted(keep), chosen


def build(record, text, report=False):
    recipe = RECIPES.get(record["id"])
    if recipe is None:
        fail(f"no recipe for {record['id']}: add one to RECIPES")
    cell, operators, sites = parse_cif(text)
    vectors = cell_vectors(cell)
    block = crystal_block(vectors, unit_cell(operators, sites), recipe["nodes"])
    neighbours = find_bonds(block)
    centres = [cartesian(vectors, node) for node in recipe["nodes"]]
    kept, chosen = cut_fragment(block, neighbours, centres, recipe)
    if len(kept) != recipe["atoms"]:
        fail(f"{record['id']}: the fragment has {len(kept)} atoms, expected {recipe['atoms']}")

    # View frame: x to the right, y up, z towards the viewer.
    up = unit(cartesian(vectors, recipe["up"]))
    front = cartesian(vectors, recipe["front"])
    front = unit(tuple(front[i] - dot(front, up) * up[i] for i in range(3)))
    right = cross(up, front)
    turn = math.radians(recipe["turn"])
    origin = tuple(sum(block[i][1][axis] for i in chosen) / len(chosen) for axis in range(3))

    def place(position):
        moved = tuple(position[i] - origin[i] for i in range(3))
        x, y, z = dot(moved, right), dot(moved, up), dot(moved, front)
        x, z = x * math.cos(turn) + z * math.sin(turn), z * math.cos(turn) - x * math.sin(turn)
        return tuple(round(value / UNIT) for value in (x, y, z))

    species = [e for e in ORDER if any(block[i][0] == e for i in kept)]
    placed = sorted((species.index(block[i][0]), place(block[i][1]), i) for i in kept)
    new_index = {old: new for new, (_, _, old) in enumerate(placed)}
    bonds = sorted({(min(new_index[i], new_index[j]), max(new_index[i], new_index[j]))
                    for i in kept for j in neighbours[i] if j in new_index})

    if report:
        counts = {e: sum(1 for i in kept if block[i][0] == e) for e in species}
        degree = sorted({(block[i][0], sum(1 for j in neighbours[i] if j in new_index)) for i in chosen})
        loose = sum(1 for i in kept if not any(j in new_index for j in neighbours[i]))
        spans = [max(p[axis] for _, p, _ in placed) - min(p[axis] for _, p, _ in placed) for axis in range(3)]
        print(f"{record['id']}: {len(kept)} atoms {counts}, {len(bonds)} bonds, "
              f"metal coordination {degree}, unbonded atoms {loose}, "
              f"extent {[round(s * UNIT, 1) for s in spans]} Å")

    return {
        "id": record["id"],
        "unit": UNIT,
        "species": species,
        "atoms": [value for kind, position, _ in placed for value in (kind, *position)],
        "bonds": [index for pair in bonds for index in pair],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--cif-dir", help="folder holding the coordinate files; missing ones are downloaded into it")
    parser.add_argument("--out", default=str(OUT), help="output folder (default: assets/structures)")
    parser.add_argument("--report", action="store_true", help="print the size and bonding of each fragment")
    args = parser.parse_args()

    records = read_metadata(DATA)
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as scratch:
        for record in records:
            document = build(record, obtain(record, args.cif_dir or scratch), args.report)
            text = json.dumps(document, separators=(",", ":")) + "\n"
            (out / f"{record['id']}.json").write_text(text, encoding="utf-8")
    print(f"Wrote {len(records)} structures to {out}")


if __name__ == "__main__":
    main()
