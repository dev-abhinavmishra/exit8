/**
 * gallery.dark — the reading room behind the smoked glass always keeps
 * a cove line, a monitor face and a desk lamp burning — the occupied
 * space you check without thinking about it. Tonight the room is
 * unlit: desks and cabinets still there, nothing answering the glass.
 * Reverse of gallery.lit.
 */
import type { AnomalyDef, AnomalyInstance } from "./types";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";

export const galleryDark: AnomalyDef = {
  id: "gallery.dark",
  displayName: "Gallery Unlit",
  chapter: 1,
  category: "lighting",
  detectability: "moderate",
  weight: 1.0,
  progressionRange: [0, 100],
  requires: ["wall.gallery.cove", "wall.gallery.monitor", "wall.gallery.lamp"],
  excludes: ["gallery.occupied", "gallery.lit", "gallery.frost"],
  testSeed: "test.gallery.dark",
  dangerous: false,
  activate(ctx): AnomalyInstance {
    const { world } = ctx;
    const lamps = [
      world.registry.mesh("wall.gallery.cove"),
      world.registry.mesh("wall.gallery.monitor"),
      world.registry.mesh("wall.gallery.lamp"),
    ];
    // capture per-mesh materials — the monitor carries mats.terminal, so
    // a blanket trofferLit restore would kill its live text for good
    const restore = lamps.map((m) => m.material ?? null);
    const deadMonitor = new StandardMaterial("mat.gallery.deadMonitor", ctx.scene);
    deadMonitor.diffuseColor = new Color3(0.025, 0.03, 0.032);
    deadMonitor.specularColor = new Color3(0.02, 0.02, 0.02);
    deadMonitor.disableLighting = true;
    const deadFixture = new StandardMaterial("mat.gallery.deadFixture", ctx.scene);
    deadFixture.diffuseColor = new Color3(0.045, 0.043, 0.039);
    deadFixture.specularColor = new Color3(0.01, 0.01, 0.01);
    deadFixture.disableLighting = true;
    lamps.forEach((m, i) => (m.material = i === 1 ? deadMonitor : deadFixture));
    // the room's own PointLight is scene-level — dim it or the dead
    // gallery keeps glowing
    const gz = world.zones.find((z) => z.name === "gallery");
    const extras = gz ? gz.extraLights.map((l) => l.intensity) : [];
    if (gz) for (const l of gz.extraLights) l.intensity = 0;
    return {
      update() {},
      cleanup() {
        lamps.forEach((m, i) => (m.material = restore[i] ?? null));
        if (gz) gz.extraLights.forEach((l, i) => (l.intensity = extras[i] ?? l.intensity));
        deadMonitor.dispose();
        deadFixture.dispose();
      },
    };
  },
};
