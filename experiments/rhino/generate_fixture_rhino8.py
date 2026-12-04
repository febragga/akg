# -*- coding: utf-8 -*-
"""Generate isolated QA files with RhinoCommon. Run in Rhino 8 via RunPythonScript."""
import json
import os
import traceback

import Rhino
import System
from System.Drawing import Bitmap, Color
from System.Drawing.Imaging import ImageFormat

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUTPUT = os.path.join(ROOT, "geogenviewer", "test-results", "v011", "rhino8")
if not os.path.isdir(OUTPUT):
    os.makedirs(OUTPUT)

G = Rhino.Geometry


def attributes(name, layer):
    result = Rhino.DocObjects.ObjectAttributes()
    result.Name = name
    result.LayerIndex = layer
    result.SetUserString("Dataset", "AKG independent RhinoCommon fixture")
    return result


def xyz(point):
    return [float(point.X), float(point.Y), float(point.Z)]


def mesh(x=0):
    result = G.Mesh()
    for point in [(x, 0, 0), (x + 1000, 0, 0), (x + 1000, 500, 0), (x, 500, 0)]:
        result.Vertices.Add(*point)
    result.Faces.AddFace(0, 1, 2, 3)
    for uv in [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]:
        result.TextureCoordinates.Add(*uv)
    result.Normals.ComputeNormals()
    result.Compact()
    return result


def add_layer(doc, name, parent=None, color=Color.SteelBlue):
    layer = Rhino.DocObjects.Layer()
    layer.Name = name
    layer.Color = color
    if parent is not None:
        layer.ParentLayerId = doc.Layers[parent].Id
    return doc.Layers.Add(layer)


def generate(version, unit=None):
    doc = Rhino.RhinoDoc.CreateHeadless(None)
    system, label, meters_per_unit = unit or (Rhino.UnitSystem.Millimeters, "mm", 0.001)
    basename = "rhino-common-v%d" % version + ("-" + label if unit else "")
    expected = {"writer": Rhino.RhinoApp.Version.ToString(), "fileVersion": version, "units": label,
                "metersPerUnit": meters_per_unit, "objects": []}
    try:
        doc.ModelUnitSystem = system
        doc.ModelAbsoluteTolerance = 0.01
        doc.Strings.SetString("AKG", "origem", "RhinoCommon independente")
        architecture = add_layer(doc, "Arquitetura")
        walls = add_layer(doc, "Paredes", architecture, Color.LightSalmon)
        furniture = add_layer(doc, "Mobiliario", architecture, Color.CornflowerBlue)
        material = Rhino.DocObjects.Material()
        material.Name = "Cobre sintetico"
        material.DiffuseColor = Color.Peru
        material.Transparency = 0.15
        texture_path = os.path.join(OUTPUT, "fixture-diffuse.png")
        bitmap = Bitmap(2, 2)
        try:
            bitmap.SetPixel(0, 0, Color.White)
            bitmap.SetPixel(1, 0, Color.Tomato)
            bitmap.SetPixel(0, 1, Color.CornflowerBlue)
            bitmap.SetPixel(1, 1, Color.Peru)
            bitmap.Save(texture_path, ImageFormat.Png)
        finally:
            bitmap.Dispose()
        material.SetBitmapTexture(texture_path)
        material_index = doc.Materials.Add(material)

        def add(shape, name, layer, attrs=None):
            obj_id = doc.Objects.Add(shape, attrs or attributes(name, layer))
            if obj_id == System.Guid.Empty:
                raise ValueError("Objeto nao escrito: " + name)
            box = shape.GetBoundingBox(True)
            expected["objects"].append({"guid": str(obj_id), "name": name, "class": shape.GetType().Name,
                                        "bounds": [xyz(box.Min), xyz(box.Max)], "layer": doc.Layers[layer].FullPath})
            return obj_id

        planar = mesh()
        planar.SetUserString("geometry-origin", "mesh baseline")
        material_attrs = attributes("Malha de 1000 por 500", walls)
        material_attrs.MaterialIndex = material_index
        material_attrs.MaterialSource = Rhino.DocObjects.ObjectMaterialSource.MaterialFromObject
        ids = [add(planar, "Malha de 1000 por 500", walls, material_attrs)]
        plane = G.Plane(G.Point3d(1500, 0, 0), G.Vector3d.ZAxis)
        box = G.Box(plane, G.Interval(0, 1000), G.Interval(0, 600), G.Interval(0, 300))
        without_mesh = box.ToBrep()
        ids.append(add(without_mesh, "Brep sem cache", walls))

        cached = without_mesh.DuplicateBrep()
        cached.Transform(G.Transform.Translation(0, 900, 0))
        number_cached = 0
        for face in cached.Faces:
            for part in G.Mesh.CreateFromBrep(face.DuplicateFace(False), G.MeshingParameters.QualityRenderMesh):
                face.SetMesh(Rhino.Geometry.MeshType.Render, part)
                number_cached += 1
        expected["cachedFaceMeshes"] = number_cached
        add(cached, "Brep com cache", walls)

        points = [G.Point3d(0, 900, 0), G.Point3d(500, 1250, 280), G.Point3d(950, 1500, 0), G.Point3d(1400, 1100, 75)]
        add(G.Curve.CreateInterpolatedCurve(points, 3), "Curva NURBS", architecture)
        composite = G.PolyCurve()
        composite.Append(G.LineCurve(G.Point3d(0, 1600, 0), G.Point3d(500, 1600, 0)))
        composite.Append(G.ArcCurve(G.Arc(G.Point3d(500, 1600, 0), G.Point3d(700, 1850, 0), G.Point3d(900, 1600, 0))))
        add(composite, "Curva composta", architecture)
        outline = G.Rectangle3d(G.Plane(G.Point3d(3500, 0, 0), G.Vector3d.ZAxis), 700, 500).ToNurbsCurve()
        extrusion = G.Extrusion.Create(outline, 650, True)
        add(extrusion, "Extrusao", walls)
        subd = G.SubD.CreateFromMesh(mesh())
        if subd is None:
            raise ValueError("RhinoCommon nao gerou SubD de teste")
        subd.Transform(G.Transform.Translation(3500, 900, 500))
        add(subd, "SubD de referencia", furniture)
        ids.append(add(G.Point(G.Point3d(4200, 500, 250)), "Ponto de referencia", furniture))

        doc.Groups.Add("Estrutura", System.Array[System.Guid](ids[:2]))
        doc.Groups.Add("Inspecao", System.Array[System.Guid]([ids[0], ids[-1]]))
        member = attributes("Painel da definicao", furniture)
        member.MaterialSource = Rhino.DocObjects.ObjectMaterialSource.MaterialFromParent
        base_index = doc.InstanceDefinitions.Add("Painel", "", G.Point3d.Origin,
                                                System.Array[G.GeometryBase]([mesh()]),
                                                System.Array[Rhino.DocObjects.ObjectAttributes]([member]))
        ref = G.InstanceReferenceGeometry(doc.InstanceDefinitions[base_index].Id, G.Transform.Translation(100, 0, 100))
        nested_index = doc.InstanceDefinitions.Add("Modulo", "", G.Point3d.Origin,
                                                  System.Array[G.GeometryBase]([ref]),
                                                  System.Array[Rhino.DocObjects.ObjectAttributes]([member]))
        block_attrs = attributes("Modulo espelhado", furniture)
        block_attrs.MaterialSource = Rhino.DocObjects.ObjectMaterialSource.MaterialFromObject
        block_attrs.MaterialIndex = material_index
        transform = G.Transform.Translation(2500, -800, 0) * G.Transform.Scale(G.Plane.WorldXY, -1, 1.5, 0.5)
        block_id = doc.Objects.AddInstanceObject(nested_index, transform, block_attrs)
        expected["occurrence"] = {"guid": str(block_id), "matrix": [float(value) for value in transform.ToFloatArray(False)]}

        view = Rhino.Display.RhinoViewport()
        view_name = "Vista Rhino de referencia"
        view.SetProjection(Rhino.Display.DefinedViewportProjection.Perspective, view_name, True)
        view.SetCameraLocations(G.Point3d(1400, -200, 300), G.Point3d(4300, -3700, 2500))
        view_info = Rhino.DocObjects.ViewInfo(view)
        view_info.Name = view_name

        write = Rhino.FileIO.FileWriteOptions()
        write.FileVersion = version
        write.SuppressDialogBoxes = True
        path = os.path.join(OUTPUT, basename + ".3dm")
        if not doc.WriteFile(path, write):
            raise IOError("Falha ao escrever " + path)
        archive = Rhino.FileIO.File3dm.Read(path)
        try:
            archive.NamedViews.Add(view_info)
            if not archive.EmbeddedFiles.Add(texture_path):
                raise IOError("Falha ao embutir a textura de teste")
            opts = Rhino.FileIO.File3dmWriteOptions()
            opts.Version = version
            opts.SaveRenderMeshes = True
            if not archive.Write(path, opts):
                raise IOError("Falha ao escrever vista e textura")
        finally:
            archive.Dispose()
        expected["namedView"] = view_info.Name
        with open(os.path.join(OUTPUT, basename + ".json"), "w") as handle:
            json.dump(expected, handle, indent=2)
    finally:
        doc.Dispose()


if __name__ == "__main__":
    try:
        generate(8)
        generate(7)
        generate(8, (Rhino.UnitSystem.Feet, "ft", 0.3048))
        with open(os.path.join(OUTPUT, "status.txt"), "w") as log:
            log.write("OK")
    except Exception:
        with open(os.path.join(OUTPUT, "status.txt"), "w") as log:
            log.write(traceback.format_exc())
        raise
