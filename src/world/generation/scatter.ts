/**
 * Loop scatter — harmless baseline ephemera that re-placed every loop.
 * The corridor's fiction is that it is never pixel-identical: papers,
 * a cone, a carton drift between inspections, so a changed detail is
 * NOT automatically a divergence. Scatter is never registered, never
 * required by an anomaly, and never sits on an evidence anchor.
 */
import type { Scene } from "@babylonjs/core/scene";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { RngStream } from "../../game/state/rng";
import * as kit from "./kit";
import type { MaterialSet } from "../materials/library";

interface ScatterVariant {
  /** unregistered mesh root — hidden between loops */
  node: TransformNode;
  spots: { x: number; z: number; yaw?: number }[];
  /** where this variant sat at the end of last loop's refresh, if placed */
  last?: { x: number; z: number; yaw: number };
}

export interface ScatterPool {
  /** Re-place a seeded subset for this loop index (0 = pre-loop clear). */
  refresh(loopIndex: number): void;
  /**
   * memory.persist — re-place the nth previously-placed variant at the
   * exact spot it occupied last loop, enabled even if this loop's draw
   * left it out. The corridor re-dresses everything else; one detail
   * refuses to move.
   */
  repeatLast(idx: number): void;
}

export function buildScatter(
  scene: Scene,
  parent: TransformNode,
  mats: MaterialSet,
  runSeed: string,
  registry?: { register(name: string, node: TransformNode): void },
): ScatterPool {
  // registered anchor so anomalies can name scatter as a dependency
  // without any individual variant becoming a registry node
  const anchor = new TransformNode("dress.scatter", scene);
  anchor.parent = parent;
  registry?.register("dress.scatter", anchor);
  const paper = new StandardMaterial("mat.scatter.paper", scene);
  paper.diffuseColor = new Color3(0.55, 0.52, 0.45);
  paper.specularColor = new Color3(0, 0, 0);
  const coneMat = new StandardMaterial("mat.scatter.cone", scene);
  coneMat.diffuseColor = new Color3(0.62, 0.2, 0.06);
  coneMat.specularColor = new Color3(0.08, 0.08, 0.08);
  const cartonMat = new StandardMaterial("mat.scatter.carton", scene);
  cartonMat.diffuseColor = new Color3(0.47, 0.35, 0.23);
  cartonMat.specularColor = new Color3(0.035, 0.03, 0.025);
  const cartonTape = new StandardMaterial("mat.scatter.carton.tape", scene);
  cartonTape.diffuseColor = new Color3(0.58, 0.44, 0.27);
  cartonTape.specularColor = new Color3(0.07, 0.06, 0.04);
  const cartonInk = new StandardMaterial("mat.scatter.carton.ink", scene);
  cartonInk.diffuseColor = new Color3(0.18, 0.16, 0.13);
  cartonInk.specularColor = Color3.Black();
  const wetSignTexture = new DynamicTexture("tex.scatter.wetSign", { width: 256, height: 256 }, scene, true);
  const wetSignContext = wetSignTexture.getContext() as unknown as CanvasRenderingContext2D;
  wetSignContext.fillStyle = "#e2b82f";
  wetSignContext.fillRect(0, 0, 256, 256);
  wetSignContext.strokeStyle = "#28251d";
  wetSignContext.lineWidth = 8;
  wetSignContext.strokeRect(5, 5, 246, 246);
  wetSignContext.fillStyle = "#25231d";
  wetSignContext.beginPath();
  wetSignContext.moveTo(128, 24);
  wetSignContext.lineTo(177, 109);
  wetSignContext.lineTo(79, 109);
  wetSignContext.closePath();
  wetSignContext.fill();
  wetSignContext.fillStyle = "#e2b82f";
  wetSignContext.font = "bold 62px Arial, sans-serif";
  wetSignContext.textAlign = "center";
  wetSignContext.textBaseline = "middle";
  wetSignContext.fillText("!", 128, 73);
  wetSignContext.fillStyle = "#25231d";
  wetSignContext.font = "bold 27px Arial, sans-serif";
  wetSignContext.fillText("CAUTION", 128, 153);
  wetSignContext.font = "bold 24px Arial, sans-serif";
  wetSignContext.fillText("WET FLOOR", 128, 202);
  wetSignTexture.update();
  const wetMat = new StandardMaterial("mat.scatter.wet", scene);
  wetMat.diffuseTexture = wetSignTexture;
  wetMat.specularColor = new Color3(0.08, 0.075, 0.055);
  wetMat.specularPower = 32;

  const variants: ScatterVariant[] = [];

  const node = (name: string) => {
    const n = new TransformNode(`dress.scatter.${name}`, scene);
    n.parent = anchor;
    n.setEnabled(false);
    return n;
  };

  // loose papers — three flat sheets drifting mid-corridor (bare-floor
  // only: evidence notes never sit on open floor, so these can't be
  // mistaken for one)
  {
    const n = node("papers");
    for (let i = 0; i < 3; i++) {
      const p = kit.plane(`dress.scatter.papers.${i}`, 0.2, 0.28, paper, scene, n);
      p.rotation.x = Math.PI / 2;
      p.rotation.z = i * 1.9 + 0.3;
      p.position.set((i - 1) * 0.22, 0.006 + i * 0.001, i * 0.18 - 0.15);
    }
    variants.push({
      node: n,
      spots: [
        { x: 0.3, z: 8 },
        { x: -0.5, z: 22 },
        { x: 0.7, z: 34 },
        { x: -0.9, z: 48 },
      ],
    });
  }

  // traffic cone
  {
    const n = node("cone");
    const c = CreateCylinder(
      "dress.scatter.cone.body",
      { height: 0.34, diameterTop: 0.05, diameterBottom: 0.22, tessellation: 10 },
      scene,
    );
    c.material = coneMat;
    c.parent = n;
    c.position.y = 0.17;
    const base = kit.box("dress.scatter.cone.base", 0.26, 0.02, 0.26, mats.rubber, scene, n);
    base.position.y = 0.01;
    const col = kit.collider("dress.scatter.cone.col", 0.3, 0.4, 0.3, new Vector3(0, 0.2, 0), scene, n);
    void col;
    variants.push({
      node: n,
      spots: [
        { x: 1.2, z: 12 },
        { x: -1.2, z: 30 },
        { x: 1.25, z: 44 },
      ],
    });
  }

  // mop bucket — dark tub + handle
  {
    const n = node("bucket");
    const tub = CreateCylinder(
      "dress.scatter.bucket.tub",
      { height: 0.26, diameter: 0.3, tessellation: 12 },
      scene,
    );
    tub.material = mats.rubber;
    tub.parent = n;
    tub.position.y = 0.13;
    const handle = kit.box("dress.scatter.bucket.handle", 0.02, 0.18, 0.3, mats.steel, scene, n);
    handle.position.y = 0.33;
    kit.collider("dress.scatter.bucket.col", 0.34, 0.3, 0.34, new Vector3(0, 0.15, 0), scene, n);
    variants.push({
      node: n,
      spots: [
        { x: -1.3, z: 17 },
        { x: 1.3, z: 39 },
        { x: -1.35, z: 51 },
      ],
    });
  }

  // cardboard carton
  {
    const n = node("carton");
    const b = kit.box("dress.scatter.carton.box", 0.38, 0.3, 0.3, cartonMat, scene, n);
    b.position.y = 0.15;
    const lid = kit.box("dress.scatter.carton.lid", 0.4, 0.03, 0.32, cartonMat, scene, n);
    lid.position.y = 0.315;
    // The closed flaps meet under a strip of aged kraft tape. Small labels
    // on both short ends make the carton read as handled stock, not a plain
    // primitive; the paired labels stay readable after the scatter yaw.
    const topTape = kit.box("dress.scatter.carton.tape.top", 0.4, 0.006, 0.05, cartonTape, scene, n);
    topTape.position.y = 0.333;
    for (const sx of [-1, 1]) {
      const endTape = kit.box(`dress.scatter.carton.tape.end.${sx}`, 0.006, 0.1, 0.05, cartonTape, scene, n);
      endTape.position.set(sx * 0.193, 0.09, 0);
      const label = kit.box(`dress.scatter.carton.label.${sx}`, 0.003, 0.085, 0.14, paper, scene, n);
      label.position.set(sx * 0.192, 0.215, 0);
      for (let i = 0; i < 5; i++) {
        const bar = kit.box(
          `dress.scatter.carton.barcode.${sx}.${i}`,
          0.002,
          0.028,
          0.003 + (i % 2) * 0.002,
          cartonInk,
          scene,
          n,
        );
        bar.position.set(sx * 0.1938, 0.205, -0.04 + i * 0.01);
      }
    }
    kit.collider("dress.scatter.carton.col", 0.42, 0.34, 0.34, new Vector3(0, 0.17, 0), scene, n);
    variants.push({
      node: n,
      spots: [
        { x: 1.35, z: 6 },
        { x: -1.35, z: 29 },
        { x: 1.35, z: 46 },
      ],
    });
  }

  // power cord snaking from the wall
  {
    const n = node("cord");
    const a = kit.box("dress.scatter.cord.a", 1.1, 0.015, 0.03, mats.rubber, scene, n);
    a.position.set(-0.5, 0.008, 0);
    const b = kit.box("dress.scatter.cord.b", 0.03, 0.015, 0.8, mats.rubber, scene, n);
    b.position.set(0, 0.008, 0.4);
    variants.push({
      node: n,
      spots: [
        { x: 1.05, z: 14 },
        { x: -1.15, z: 36 },
      ],
    });
  }

  // rolled floor mat at a wall base
  {
    const n = node("matRoll");
    const rollMat = new StandardMaterial("mat.scatter.matRoll", scene);
    rollMat.diffuseColor = new Color3(0.055, 0.06, 0.055);
    rollMat.specularColor = new Color3(0.035, 0.038, 0.033);
    rollMat.specularPower = 24;
    const tieMat = new StandardMaterial("mat.scatter.matRoll.tie", scene);
    tieMat.diffuseColor = new Color3(0.13, 0.11, 0.08);
    tieMat.specularColor = new Color3(0.035, 0.03, 0.02);
    const r = CreateCylinder(
      "dress.scatter.matRoll.body",
      { height: 1.0, diameter: 0.2, tessellation: 16 },
      scene,
    );
    r.material = rollMat;
    r.parent = n;
    r.rotation.x = Math.PI / 2;
    r.position.y = 0.11;
    for (const z of [-0.28, 0.28]) {
      const tie = CreateTorus(
        `dress.scatter.matRoll.tie.${z}`,
        { diameter: 0.205, thickness: 0.012, tessellation: 16 },
        scene,
      );
      tie.material = tieMat;
      tie.parent = n;
      tie.position.set(0, 0.11, z);
    }
    // Store the roll lengthwise along the wall so it doesn't jut across the
    // walking line. Match the physics proxy to the new corridor-parallel axis.
    kit.collider("dress.scatter.matRoll.col", 0.22, 0.24, 1.0, new Vector3(0, 0.12, 0), scene, n);
    variants.push({
      node: n,
      spots: [
        { x: -1.84, z: 10 },
        { x: 1.84, z: 42 },
      ],
    });
  }

  // wet-floor A-frame
  {
    const n = node("wetSign");
    const a = kit.plane("dress.scatter.wet.a", 0.34, 0.3, wetMat, scene, n);
    a.rotation.x = -0.35;
    a.position.set(0, 0.16, 0.06);
    const b = kit.plane("dress.scatter.wet.b", 0.34, 0.3, wetMat, scene, n);
    b.rotation.x = 0.35;
    b.rotation.y = Math.PI;
    b.position.set(0, 0.16, -0.06);
    kit.collider("dress.scatter.wet.col", 0.36, 0.34, 0.2, new Vector3(0, 0.17, 0), scene, n);
    variants.push({
      node: n,
      spots: [
        { x: 0.4, z: 20 },
        { x: -0.4, z: 38 },
      ],
    });
  }

  return {
    refresh(loopIndex: number) {
      const rng = new RngStream("loop.dressing", runSeed, `loop${loopIndex}`);
      for (const v of variants) v.node.setEnabled(false);
      const k = rng.int(0, 4); // 0–3 pieces per loop
      const pool = [...variants];
      for (let i = 0; i < k && pool.length > 0; i++) {
        const pick = pool.splice(rng.int(0, pool.length), 1)[0]!;
        const spot = pick.spots[rng.int(0, pick.spots.length)]!;
        const yaw = spot.yaw ?? rng.range(-0.35, 0.35) + (spot.x < 0 ? 0 : Math.PI);
        pick.node.position.set(spot.x, 0, spot.z);
        pick.node.rotation.y = yaw;
        pick.last = { x: spot.x, z: spot.z, yaw };
        pick.node.setEnabled(true);
      }
    },
    repeatLast(idx: number) {
      const cands = variants.filter((v) => v.last !== undefined);
      const v = cands[idx % cands.length] ?? variants[0];
      if (!v) return;
      const at = v.last ?? { ...v.spots[0]!, yaw: 0 };
      v.node.position.set(at.x, 0, at.z);
      v.node.rotation.y = at.yaw;
      v.node.setEnabled(true);
    },
  };
}
