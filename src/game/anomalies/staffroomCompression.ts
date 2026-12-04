import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { LAYOUT } from "../../world/generation/concourse";
import type { AnomalyDef } from "./types";

export const staffroomCompression: AnomalyDef = {
  id: "staffroom.compression",
  displayName: "The Room Comes Down",
  chapter: 2,
  category: "spatial",
  detectability: "unmistakable",
  weight: 0.85,
  progressionRange: [24, 100],
  requires: ["staffroom.door.leaf"],
  excludes: ["staffroom.ajar", "staffroom.occupied", "locker.banging", "corridor.mirror"],
  testSeed: "test.staffroom.compression",
  dangerous: true,
  activate(ctx) {
    const { scene, world, player, audio, reducedEffects } = ctx;
    const door = world.registry.mesh("staffroom.door.leaf");
    const savedAngle = door.rotation.y;
    const savedPosition = door.position.clone();
    const wallX = LAYOUT.corridor.xHalf;
    const z = door.position.z;
    door.rotation.y = 1.34;
    door.position.x += Math.sin(1.34) * 0.53;
    door.position.z += (Math.cos(1.34) - 1) * 0.53;
    const anchor = new Vector3(wallX + 1.0, 1.9, z);
    const light = new PointLight("anomaly.staffroom.compression.light", anchor, scene);
    light.diffuse.set(0.34, 0.79, 0.95);
    light.range = 3.3;
    light.intensity = 0.8;

    const enamel = new StandardMaterial("mat.staffroom.compression", scene);
    enamel.diffuseColor.set(0.11, 0.17, 0.18);
    enamel.emissiveColor.set(0.022, 0.07, 0.081);
    enamel.specularColor = Color3.Black();
    const ribs: Mesh[] = [];
    // Suspended baffles descend within the room. They stop behind the
    // threshold, leaving a clear path back even after the impact.
    for (let i = 0; i < 7; i++) {
      const rib = CreateBox(
        `anomaly.staffroom.baffle.${i}`,
        { width: 0.255, height: 0.13, depth: 1.18 },
        scene,
      );
      rib.position.set(wallX + 0.24 + i * 0.257, 2.19 - i * 0.034, z);
      rib.material = enamel;
      ribs.push(rib);
    }
    let linger = 0;
    let warned = false;
    let caught = false;
    return {
      update(dt) {
        const p = player.position;
        const inside = p.x > wallX + 0.19 && p.x < wallX + 2.35 && Math.abs(p.z - z) < 0.63;
        linger = inside ? linger + dt : 0;
        if (linger >= 1.2 && !warned) {
          warned = true;
          audio.playGroan(anchor, "the ceiling is moving");
        }
        if (linger >= 3.6 && !caught) {
          caught = true;
          ctx.penalize?.(7);
          if (!reducedEffects && !ctx.reducedStartle) player.jolt(0.8);
          if (!ctx.reducedStartle) audio.playClang(anchor);
          audio.caption("the ceiling drops", anchor);
          light.diffuse.set(0.86, 0.18, 0.08);
        }
        for (const [i, rib] of ribs.entries()) {
          const target = 2.19 - i * 0.034 - (caught ? 0.44 : Math.min(0.25, linger * 0.07));
          rib.position.y +=
            (target - rib.position.y) *
            Math.min(1, dt * (reducedEffects || ctx.reducedStartle ? 2 : caught ? 24 : 3));
        }
      },
      cleanup() {
        door.rotation.y = savedAngle;
        door.position.copyFrom(savedPosition);
        ribs.forEach((rib) => rib.dispose());
        enamel.dispose();
        light.dispose();
      },
    };
  },
};
