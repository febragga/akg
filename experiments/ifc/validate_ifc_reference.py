"""Independent IFC reference using IfcOpenShell. Run against the local QA corpus."""

import argparse
import json
from pathlib import Path

import ifcopenshell
import ifcopenshell.geom
import ifcopenshell.util.element
import ifcopenshell.util.unit


def shape_info(product, settings, factor):
    shape = ifcopenshell.geom.create_shape(settings, product)
    coords = [float(value) * factor for value in shape.geometry.verts]
    faces = list(shape.geometry.faces)
    if not coords:
        return None
    axes = [coords[i::3] for i in range(3)]
    # Signed tetrahedron sum, shifted to one point for stability on a survey grid.
    origin = coords[:3]
    points = [tuple(coords[i + j] - origin[j] for j in range(3)) for i in range(0, len(coords), 3)]
    volume = 0.0
    for i in range(0, len(faces), 3):
        a, b, c = [points[faces[i + j]] for j in range(3)]
        volume += (a[0] * (b[1] * c[2] - b[2] * c[1])
                   + a[1] * (b[2] * c[0] - b[0] * c[2])
                   + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    return {"bounds": [[min(axis) for axis in axes], [max(axis) for axis in axes]],
            "triangles": len(faces) // 3, "meshVolumeM3": abs(volume)}


def report(path, max_shapes, source_unit_geometry):
    model = ifcopenshell.open(path)
    settings = ifcopenshell.geom.settings()
    settings.set("use-world-coords", True)
    length_scale = ifcopenshell.util.unit.calculate_unit_scale(model)
    factor = length_scale if source_unit_geometry else 1.0
    products = model.by_type("IfcProduct")
    elements = []
    remaining = max_shapes
    for product in products:
        entry = {"id": product.id(), "globalId": product.GlobalId, "className": product.is_a(), "name": product.Name,
                 "type": None, "container": None,
                 "propertySets": ifcopenshell.util.element.get_psets(product, should_inherit=False)}
        product_type = ifcopenshell.util.element.get_type(product)
        container = ifcopenshell.util.element.get_container(product, should_get_direct=True)
        if product_type:
            entry["type"] = product_type.id()
        if container:
            entry["container"] = container.id()
        if product.Representation and remaining and not product.is_a("IfcOpeningElement"):
            remaining -= 1
            try:
                entry["shape"] = shape_info(product, settings, factor)
            except (ValueError, RuntimeError) as error:
                entry["shapeError"] = str(error)
        elements.append(entry)

    return {"reader": ifcopenshell.version, "schema": model.schema_identifier,
            "lengthToMeters": length_scale, "oracleGeometryScaleApplied": factor,
            "roots": [{"id": item.id(), "globalId": item.GlobalId, "className": item.is_a()} for item in model.by_type("IfcRoot")],
            "relationships": [{"id": item.id(), "className": item.is_a()} for item in model.by_type("IfcRelationship")],
            "products": elements}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, nargs="+")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--max-shapes", default=75, type=int)
    parser.add_argument("--source-unit-geometry", action="append", default=[], metavar="FILE_STEM",
                        help="Convert oracle vertices from source units for a verified reader exception.")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    for path in args.input:
        result = report(path, args.max_shapes, path.stem in args.source_unit_geometry)
        filename = args.output / (path.stem + ".json")
        filename.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
        print(path.name, result["schema"], len(result["roots"]), len(result["products"]))


if __name__ == "__main__":
    main()
