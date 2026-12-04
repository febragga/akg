"""Generate and inspect independent SketchUp fixtures with an installed C API."""
import argparse
import ctypes as c
import json
import os
from pathlib import Path


class Ref(c.Structure):
    _fields_ = [("ptr", c.c_void_p)]


class Point(c.Structure):
    _fields_ = [(axis, c.c_double) for axis in "xyz"]

    def values(self):
        return [self.x, self.y, self.z]


class Bounds(c.Structure):
    _fields_ = [("minimum", Point), ("maximum", Point)]


P = c.POINTER


class SketchUp:
    def __init__(self, library):
        self.dll = c.CDLL(str(library))

    def call(self, name, types, *args, check=True):
        fn = getattr(self.dll, "SU" + name)
        fn.argtypes, fn.restype = types, c.c_int if check else None
        code = fn(*args)
        if check and code:
            raise RuntimeError(f"SU{name} = {code}")

    def ref(self, name, types=(), *args):
        value = Ref()
        self.call(name, [*types, P(Ref)], *args, c.byref(value))
        return value

    def fill(self, contents, outer, hole=None):
        geo = self.ref("GeometryInputCreate")
        try:
            points = outer + (hole or [])
            for xyz in points:
                self.call("GeometryInputAddVertex", [Ref, P(Point)], geo, c.byref(Point(*xyz)))
            loop = self.loop(range(len(outer)))
            index = c.c_size_t()
            self.call("GeometryInputAddFace", [Ref, P(Ref), P(c.c_size_t)], geo, c.byref(loop), c.byref(index))
            if hole:
                loop = self.loop(range(len(outer), len(points)))
                self.call("GeometryInputFaceAddInnerLoop", [Ref, c.c_size_t, P(Ref)], geo, index, c.byref(loop))
            self.call("EntitiesFill", [Ref, Ref, c.c_bool], contents, geo, True)
        finally:
            self.call("GeometryInputRelease", [P(Ref)], c.byref(geo))

    def loop(self, indexes):
        loop = self.ref("LoopInputCreate")
        for i in indexes:
            self.call("LoopInputAddVertexIndex", [Ref, c.c_size_t], loop, i)
        return loop

    def generate(self, target, grid=0):
        model = self.ref("ModelCreate")
        try:
            root = self.ref("ModelGetEntities", [Ref], model)
            outer = [(0, 0, 0), (100, 0, 0), (100, 40, 0), (0, 40, 0)]
            hole = [(20, 10, 0), (20, 30, 0), (60, 30, 0), (60, 10, 0)]
            self.fill(root, outer, hole)
            block = self.ref("ComponentDefinitionCreate")
            self.call("ComponentDefinitionSetName", [Ref, c.c_char_p], block, b"Window panel")
            self.call("ModelAddComponentDefinitions", [Ref, c.c_size_t, P(Ref)], model, 1, c.byref(block))
            block_contents = self.ref("ComponentDefinitionGetEntities", [Ref], block)
            self.fill(block_contents, [(0, 0, 0), (30, 0, 0), (30, 0, 20), (0, 0, 20)])
            poses = [(1, 0, 0, 0), (-1, 70, 20, 12)]
            poses += [(1, x * 36, y * 25, 0) for x in range(grid) for y in range(grid)]
            for scale, x, y, z in poses:
                instance = self.ref("ComponentDefinitionCreateInstance", [Ref], block)
                matrix = (c.c_double * 16)(scale, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1)
                self.call("ComponentInstanceSetTransform", [Ref, P(c.c_double)], instance, matrix)
                self.call("EntitiesAddInstance", [Ref, Ref, P(Ref)], root, instance, None)
            wrote = []
            for label, version in ([("repeated", 14)] if grid else [("2017", 10), ("2020", 13), ("versionless", 14)]):
                name = target / f"native-{label}.skp"
                try:
                    self.call("ModelSaveToFileWithVersion", [Ref, c.c_char_p, c.c_int], model, str(name).encode(), version)
                except RuntimeError as error:
                    print(f"{name.name}: {error}")
                else:
                    wrote.append(name)
            return wrote
        finally:
            self.call("ModelRelease", [P(Ref)], c.byref(model))

    def inspect(self, name):
        model = Ref()
        self.call("ModelCreateFromFile", [P(Ref), c.c_char_p], c.byref(model), str(name).encode())
        try:
            version = [c.c_int() for _ in range(3)]
            self.call("ModelGetVersion", [Ref, P(c.c_int), P(c.c_int), P(c.c_int)], model, *(c.byref(v) for v in version))
            root = self.ref("ModelGetEntities", [Ref], model)
            bounds = Bounds()
            self.call("EntitiesGetBoundingBox", [Ref, P(Bounds)], root, c.byref(bounds))
            return {"name": name.name, "version": [v.value for v in version], "minIn": bounds.minimum.values(),
                    "maxIn": bounds.maximum.values(), "geometry": self.inspect_entities(root)}
        finally:
            self.call("ModelRelease", [P(Ref)], c.byref(model))

    def elements(self, cells, suffix):
        count = c.c_size_t()
        self.call("EntitiesGetNum" + suffix, [Ref, P(c.c_size_t)], cells, c.byref(count))
        refs = (Ref * count.value)()
        if count.value:
            self.call("EntitiesGet" + suffix, [Ref, c.c_size_t, P(Ref), P(c.c_size_t)], cells, count.value, refs, c.byref(count))
        return refs[:count.value]

    def inspect_entities(self, cells, depth=0):
        if depth > 32:
            raise ValueError("Native reference depth exceeds 32")
        faces = []
        for face in self.elements(cells, "Faces"):
            area, holes = c.c_double(), c.c_size_t()
            self.call("FaceGetArea", [Ref, P(c.c_double)], face, c.byref(area))
            self.call("FaceGetNumInnerLoops", [Ref, P(c.c_size_t)], face, c.byref(holes))
            faces.append({"areaIn2": area.value, "holes": holes.value})
        children = []
        for instance in self.elements(cells, "Instances"):
            matrix = (c.c_double * 16)()
            self.call("ComponentInstanceGetTransform", [Ref, P(c.c_double)], instance, matrix)
            definition = self.ref("ComponentInstanceGetDefinition", [Ref], instance)
            nested = self.ref("ComponentDefinitionGetEntities", [Ref], definition)
            children.append({"matrix": list(matrix), **self.inspect_entities(nested, depth + 1)})
        for group in self.elements(cells, "Groups"):
            matrix = (c.c_double * 16)()
            self.call("GroupGetTransform", [Ref, P(c.c_double)], group, matrix)
            nested = self.ref("GroupGetEntities", [Ref], group)
            children.append({"matrix": list(matrix), **self.inspect_entities(nested, depth + 1)})
        return {"faces": faces, "children": children}


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--dll", type=Path, required=True)
    args.add_argument("--output", type=Path, required=True)
    args.add_argument("--grid", type=int, default=0)
    args.add_argument("--inspect", type=Path, nargs="+")
    options = args.parse_args()
    options.output.mkdir(parents=True, exist_ok=True)
    library = options.dll.resolve()
    with os.add_dll_directory(str(library.parent)):
        sketchup = SketchUp(library)
        sketchup.call("Initialize", [], check=False)
        try:
            files = options.inspect or sketchup.generate(options.output.resolve(), options.grid)
            result = [sketchup.inspect(file.resolve()) for file in files]
        finally:
            sketchup.call("Terminate", [], check=False)
    (options.output / ("sdk-grid.json" if options.grid else "sdk-reference.json")).write_text(json.dumps(result, indent=2) + "\n", encoding="utf8")
    print([(entry["name"], entry["version"], entry["minIn"], entry["maxIn"]) for entry in result])


if __name__ == "__main__":
    main()
