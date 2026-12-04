/**
 * Static mesh merge — the M5 draw-call lever. Dozens of small decorative
 * pieces (ceiling trays, hangers, seams, grime, conduit risers) each cost
 * a draw call; no anomaly or loop system reaches them by name, so they
 * collapse into one mesh per material family.
 *
 * HARD RULE: only prefixes in STATIC_PREFIXES may merge. Anything a
 * registry anchor, `requires`, `getMeshByName`, or per-loop scatter can
 * reach must stay a discrete mesh — merging it would silently break the
 * anomaly that hides or moves it.
 */
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";

const STATIC_PREFIXES = [
  "dress.al.wall.",
  "dress.tray.",
  "dress.pipehang.",
  "dress.pipejoint.",
  "dress.pipebranch.",
  "dress.conduit.",
  "dress.hanger.",
  "dress.jbox.",
  "dress.jstub.",
  "dress.seam.",
  "dress.drain.",
  "dress.grime.",
  "dress.wallwear.base.",
  "dress.cabseam.",
  "dress.cabpull.",
  "dress.ceilseam.",
  "dress.ceilrail.",
  "dress.ceilperim.",
  "dress.ao.",
  "dress.rail.",
  "dress.pilaster.",
  "dress.gal.",
  "dress.bench.",
  "dress.sprinkler.",
  "dress.threshold.",
  "dress.cablabel.",
  "dress.scuff.",
  "dress.dome.",
  "dress.tactile.",
  "dress.callpoint.",
  "dress.emlight.",
  "dress.hatch.",
  "dress.stain.",
  "dress.pahorn.",
  "dress.caution.",
  "dress.troffer.louver.",
  "dress.dframe.",
  "dress.puddle.",
  "dress.doorlight.",
  "dress.duct.",
  "dress.ceilvoid",
  "dress.stencil.",
  "dress.cabfascia",
  "dress.hose.",
  "dress.cove.",
  "dress.rota.",
  "dress.routemap.",
  "dress.term.",
  "dress.floormat.",
  "dress.fborder.",
  "dress.floorseam.",
  "dress.aid.",
  "dress.wseam.",
  "dress.wpipes.",
  "wall.plaster.",
  "dress.gate.",
  "dress.wicket.",
  "dress.supply.",
  "dress.svc.clip.",
  "dress.svc.conduit.",
  "dress.svc.panel.frame.",
  "dress.soffit.",
  "dress.vent.",
  "wall.gallery.mullion.",
  "conduit.",
  "baseboard.",
  "junction.pipe.",
  "junction.bay.",
  // Archive/staffroom interiors remain in place when their registered doors
  // open. Batch only fixed root-level dressing; the moving locker row is kept
  // as its own parented assembly. Registered wear anchors use patina.*, so
  // the dress.pat.* baseline chips and scuffs are safe to fold together.
  "dress.archives.",
  "dress.staffroom.floor",
  "dress.staffroom.ceil",
  "dress.staffroom.wall.",
  "dress.staffroom.back",
  "dress.staffroom.bench",
  "dress.staffroom.hook.",
  "dress.staffroom.bag",
  "dress.staffroom.lampCage",
  "dress.staffroom.lampCore",
  "dress.staffroom.wash",
  "dress.staffroom.pad",
  "dress.staffroom.jamb.",
  "dress.pat.",
  // These overlay meshes are authored at world positions, separate from the
  // anomaly-targeted wall/floor bases. They stay static when those bases are
  // altered, so merging preserves the existing visual and interaction paths.
  "wall.course.",
  "wall.wainscot.cap.",
  "floor.section.",
  "dress.lobby.",
];

export function mergeStaticDressing(root: TransformNode): void {
  const groups = new Map<Material, Map<string, Mesh[]>>();
  for (const m of root.getChildMeshes(false)) {
    if (!STATIC_PREFIXES.some((p) => m.name.startsWith(p))) continue;
    if (!(m instanceof Mesh)) continue; // MergeMeshes needs real meshes
    const mat = m.material;
    if (!mat) continue;
    const attributes = m.getVerticesDataKinds().sort().join("|");
    const materialGroups = groups.get(mat) ?? new Map<string, Mesh[]>();
    const g = materialGroups.get(attributes) ?? [];
    g.push(m);
    materialGroups.set(attributes, g);
    groups.set(mat, materialGroups);
  }
  let i = 0;
  for (const [mat, attributeGroups] of groups) {
    for (const meshes of attributeGroups.values()) {
      if (meshes.length < 2) {
        meshes[0]?.freezeWorldMatrix();
        continue;
      }
      // Use 32-bit indices for large material families. Static dressing is
      // outside anomaly reach and the WebGL2/WebGPU renderers support U32
      // indices; leaving this false makes Babylon reject any family over
      // 65,535 vertices and silently leaves every source mesh as a draw call.
      const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
      if (!merged) {
        for (const mesh of meshes) mesh.freezeWorldMatrix();
        continue;
      }
      merged.name = `merged.static.${i++}`;
      merged.material = mat;
      merged.parent = root;
      merged.isVisible = true;
      merged.setEnabled(true);
      // These material batches contain only fixed dressing outside anomaly
      // reach. Freeze their world transform so Babylon skips per-frame matrix
      // recomputation for a large set of static scene geometry.
      merged.freezeWorldMatrix();
    }
  }
}
