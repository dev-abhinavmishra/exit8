/**
 * rad.leaks — the heating convector is leaking: a puddle spreads
 * under the valve end, fed by nothing you can see. Subtle
 * object-class anomaly.
 */
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { AnomalyDef, AnomalyInstance } from "./types";

export const radLeaks: AnomalyDef = {
  id: "rad.leaks",
  displayName: "Leaking Convector",
  chapter: 2,
  category: "object",
  detectability: "subtle",
  weight: 0.85,
  progressionRange: [10, 100],
  requires: ["rad.unit"],
  excludes: [],
  testSeed: "test.rad.leaks",
  dangerous: false,
  activate(ctx): AnomalyInstance {
    const { scene, world } = ctx;
    const node = world.registry.get("rad.unit");
    const spawned: { dispose(): void }[] = [];

    // A shallow elliptical pool sits on the floor under the valve. A thin
    // cylinder gives it a reliable top face; the former textured box was
    // either hidden or read as a square patch at corridor camera angles.
    const puddleMaterial = new StandardMaterial("mat.rad.leakPuddle", scene);
    puddleMaterial.diffuseColor = new Color3(0.035, 0.045, 0.05);
    puddleMaterial.specularColor = new Color3(0.14, 0.17, 0.18);
    puddleMaterial.specularPower = 96;
    puddleMaterial.alpha = 0.48;
    puddleMaterial.backFaceCulling = false;
    const puddle = CreateCylinder(
      "anomaly.rad.puddle",
      { height: 0.0025, diameter: 0.82, tessellation: 32 },
      scene,
    );
    puddle.material = puddleMaterial;
    puddle.parent = node;
    puddle.scaling = new Vector3(0.9, 1, 1.15);
    puddle.position = new Vector3(-0.25, 0.00225, 0.95);
    spawned.push(puddle);

    // a dark drip trail running down the fin face to the pool
    const drip = CreatePlane("anomaly.rad.drip", { width: 0.05, height: 0.4 }, scene);
    drip.material = world.materials.grime;
    drip.parent = node;
    drip.rotation.y = -Math.PI / 2; // face the corridor (−x)
    drip.position = new Vector3(-0.075, 0.28, 0.94);
    spawned.push(drip);

    return {
      update() {},
      cleanup() {
        for (const s of spawned) s.dispose();
        puddleMaterial.dispose();
      },
    };
  },
};
