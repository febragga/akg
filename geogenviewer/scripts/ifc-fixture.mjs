import { readFile } from "node:fs/promises";

const minimal = await readFile(new URL("../../experiments/akg/fixtures/minimal.ifc", import.meta.url), "utf8");
const guid = (id) => String(id).padStart(22, "0");

export function createIfcFixture({ count = 1, schema = "IFC4", unit = "m", offset = 0, details = false, duplicate = false } = {}) {
  const extra = [];
  let step = minimal.replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('" + schema + "'))");
  if (schema === "IFC2X3") {
    step = step.replace("#17,#21,$,.STANDARD.)", "#17,#21,$)").replace("IFCQUANTITYLENGTH('Length',$,$,3.,$)", "IFCQUANTITYLENGTH('Length',$,$,3.)");
  }
  if (unit === "mm") {
    step = step.replace(".LENGTHUNIT.,$,.METRE.", ".LENGTHUNIT.,.MILLI.,.METRE.")
      .replace("#16,3.,0.2", "#16,3000.,200.").replace("#19,2.5", "#19,2500.")
      .replace("IFCQUANTITYLENGTH('Length',$,$,3.", "IFCQUANTITYLENGTH('Length',$,$,3000.");
  }
  if (offset) {
    step = step.replace("IFCLOCALPLACEMENT($,#7)", "IFCLOCALPLACEMENT(#31,#7)");
    extra.push("#29=IFCCARTESIANPOINT((" + offset + ".,0.,0.));", "#30=IFCAXIS2PLACEMENT3D(#29,$,$);", "#31=IFCLOCALPLACEMENT($,#30);");
  }
  if (details && schema === "IFC4") {
    step = step.replace("(#10));", "(#10,#34));").replace("$,$,(#26));", "$,$,(#26,#35,#36));");
    extra.push(
      "#34=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);",
      "#35=IFCQUANTITYVOLUME('GrossVolume',$,$,1.5,$);",
      "#36=IFCQUANTITYVOLUME('NetVolume',$,$,1.3,$);",
      "#37=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.F.),$);",
      "#38=IFCPROPERTYSET('" + guid(38) + "',$,'Pset_WallCommon',$,(#37));",
      "#39=IFCWALLTYPE('" + guid(39) + "',$,'Test wall type',$,$,(#38),$,$,$,.STANDARD.);",
      "#40=IFCRELDEFINESBYTYPE('" + guid(40) + "',$,$,$,(#5),#39);",
      "#41=IFCMATERIAL('Concreto de teste',$,$);",
      "#42=IFCRELASSOCIATESMATERIAL('" + guid(42) + "',$,$,$,(#39),#41);",
      "#43=IFCPROJECTEDCRS('EPSG:31983',$,$,$,$,$,#10);",
      "#44=IFCMAPCONVERSION(#8,#43,500000.,7200000.,0.,1.,0.,1.);",
      "#45=IFCSPACE('" + guid(45) + "',$,'Espaço sem malha',$,$,$,$,$,.ELEMENT.,.INTERNAL.,$);",
      "#46=IFCRELAGGREGATES('" + guid(46) + "',$,$,$,#4,(#45));",
      "#47=IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI 60'),$);"
    );
    step = step.replace("Pset_WallCommon',$,(#23))", "Pset_WallCommon',$,(#23,#47))");
  }
  const ids = [5];
  for (let i = 1; i < count; i++) {
    const id = 100 + i;
    ids.push(id);
    const tail = schema === "IFC2X3" ? "$" : "$,.STANDARD.";
    extra.push("#" + id + "=IFCWALL('" + guid(duplicate && i === 1 ? 5 : id) + "',$,'Wall " + i + "',$,$,#17,#21," + tail + ");");
  }
  step = step.replace("(#5),#4);", "(" + ids.map((id) => "#" + id).join(",") + "),#4);");
  return step.replace(/ENDSEC;\s*END-ISO-10303-21;/, extra.join("\n") + "\nENDSEC;\nEND-ISO-10303-21;");
}

export function ifcBytes(text) { return new TextEncoder().encode(text).buffer; }
