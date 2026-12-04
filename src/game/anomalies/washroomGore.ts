import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { drawFace } from "../../world/figures";
import { LAYOUT } from "../../world/generation/concourse";
import type { AnomalyDef } from "./types";

const ROOM_Z0 = 16.55;
const ROOM_Z1 = 19.9;
const ROOM_DEPTH = 2.25;

export const washroomGore: AnomalyDef = {
  id: "washroom.gore",
  displayName: "The Washroom Is Wrong",
  chapter: 3,
  category: "spatial",
  detectability: "unmistakable",
  weight: 1,
  progressionRange: [30, 100],
  requires: ["wash.mirror", "light.wash", "wash.lamp", "wash.stall.door.1"],
  excludes: ["wash.mirror", "tap.runs", "stall.occupied", "dryer.runs"],
  testSeed: "test.washroom.gore",
  dangerous: true,
  activate(ctx) {
    const { scene, world, player, audio, reducedEffects, rng } = ctx;
    const wallX = LAYOUT.corridor.xHalf;
    const backX = wallX + ROOM_DEPTH;
    const centerZ = (ROOM_Z0 + ROOM_Z1) / 2;
    const at = new Vector3(backX - 0.6, 1.2, centerZ);
    const savedColors: [StandardMaterial, Color3][] = [];
    for (const name of ["mat.wash.tile", "mat.wash.stall", "mat.wash.door", "mat.wash.porcelain"]) {
      const material = scene.getMaterialByName(name) as StandardMaterial | null;
      if (!material) continue;
      savedColors.push([material, material.diffuseColor.clone()]);
      material.diffuseColor.set(0.26, 0.055, 0.04);
    }

    const tiles = scene.getMeshByName("wash.wall.courses");
    const baseTiles = tiles?.material as PBRMaterial | null | undefined;
    const stainedTiles = baseTiles?.clone("mat.washroom.bloodTiles");
    if (tiles && stainedTiles) {
      stainedTiles.albedoColor.set(0.49, 0.14, 0.13);
      stainedTiles.roughness = 0.48;
      tiles.material = stainedTiles;
    }

    const mirror = world.registry.mesh("wash.mirror");
    const mirrorMat = mirror.material as StandardMaterial;
    const savedMirror = mirrorMat.emissiveColor.clone();
    mirrorMat.emissiveColor.set(0.013, 0.003, 0.003);
    const lamp = world.registry.mesh("wash.lamp").material as StandardMaterial;
    const lampColor = lamp.emissiveColor.clone();
    lamp.emissiveColor.set(0.43, 0.075, 0.052);
    const light = world.registry.get("light.wash") as unknown as PointLight;
    const lightColor = light.diffuse.clone();
    const lightIntensity = light.intensity;
    light.diffuse.set(0.85, 0.14, 0.092);
    light.intensity = lightIntensity * 0.29;

    const spill = new DynamicTexture("tex.washroom.gore", { width: 512, height: 512 }, scene, true);
    const c = spill.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#4d0c13";
    c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 150; i++) {
      const x = rng.range(0, 512);
      const y = rng.range(0, 512);
      const radius = rng.range(7, 85);
      const gradient = c.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, i % 3 === 0 ? "#af293a80" : "#14040791");
      gradient.addColorStop(1, "#39050a00");
      c.fillStyle = gradient;
      c.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    spill.update();
    const blood = new StandardMaterial("mat.anomaly.gorewater", scene);
    blood.diffuseTexture = spill;
    blood.diffuseColor.set(0.55, 0.23, 0.23);
    blood.emissiveColor.set(0.135, 0.015, 0.026);
    blood.specularColor.set(0.54, 0.27, 0.3);
    blood.specularPower = 75;
    const water = CreatePlane("anomaly.gore.water", { width: ROOM_DEPTH, height: ROOM_Z1 - ROOM_Z0 }, scene);
    water.material = blood;
    water.position.set(wallX + ROOM_DEPTH / 2, 0.023, centerZ);
    water.rotation.x = Math.PI / 2;

    const streak = new DynamicTexture("tex.washroom.runnels", { width: 512, height: 512 }, scene, true);
    streak.hasAlpha = true;
    const ink = streak.getContext() as unknown as CanvasRenderingContext2D;
    for (let i = 0; i < 80; i++) {
      const x = rng.range(0, 512);
      const y = rng.range(8, 350);
      ink.strokeStyle = i % 3 === 0 ? "#a0223488" : "#600616a8";
      ink.lineWidth = rng.range(2, 11);
      ink.lineCap = "round";
      ink.beginPath();
      ink.moveTo(x, y);
      ink.bezierCurveTo(x + 6, y + 20, x - 8, y + 47, x - 4, y + rng.range(45, 150));
      ink.stroke();
    }
    streak.update();
    const stain = new StandardMaterial("mat.washroom.runnels", scene);
    stain.diffuseTexture = streak;
    stain.useAlphaFromDiffuseTexture = true;
    stain.emissiveTexture = streak;
    stain.emissiveColor.set(0.38, 0.18, 0.23);
    stain.specularColor = Color3.Black();
    const runnels = CreatePlane(
      "anomaly.washroom.runnels",
      { width: ROOM_Z1 - ROOM_Z0, height: 2.48 },
      scene,
    );
    runnels.material = stain;
    runnels.rotation.y = Math.PI / 2;
    runnels.position.set(backX - 0.009, 1.27, centerZ);

    const reflectionImage = new DynamicTexture(
      "tex.washroom.reflection",
      { width: 256, height: 320 },
      scene,
      true,
    );
    reflectionImage.hasAlpha = true;
    drawFace(reflectionImage, "eyeless");
    const reflectionMat = new StandardMaterial("mat.washroom.reflection", scene);
    reflectionMat.diffuseTexture = reflectionImage;
    reflectionMat.emissiveTexture = reflectionImage;
    reflectionMat.emissiveColor.set(0.26, 0.13, 0.13);
    reflectionMat.disableLighting = true;
    reflectionMat.useAlphaFromDiffuseTexture = true;
    const reflection = CreatePlane("anomaly.washroom.reflection", { width: 0.36, height: 0.46 }, scene);
    reflection.material = reflectionMat;
    reflection.rotation.y = Math.PI / 2;
    const glass = mirror.getAbsolutePosition();
    reflection.position.set(glass.x - 0.015, glass.y - 0.03, glass.z);
    reflection.setEnabled(false);
    let reflectionTime = 0;

    const door = world.registry.get("wash.stall.door.1");
    const doorAngle = door.rotation.y;
    const previousSpeed = player.speedScale;
    let exposure = 0;
    let armed = false;
    let struck = false;
    let settling = false;
    return {
      update(dt) {
        const p = player.position;
        const inside = p.x > wallX + 0.12 && p.x < backX && p.z > ROOM_Z0 && p.z < ROOM_Z1;
        if (!inside) {
          exposure = 0;
          armed = false;
          player.speedScale = previousSpeed;
        } else {
          exposure += dt;
          player.speedScale = previousSpeed * (1 - Math.min(0.27, exposure * 0.077));
          if (!armed && exposure >= 1.5) {
            armed = true;
            audio.playWaterPlink(at);
            audio.caption("the drain starts breathing", at);
          }
          if (!struck && exposure >= 4) {
            struck = true;
            settling = true;
            ctx.penalize?.(9);
            if (!reducedEffects && !ctx.reducedStartle) {
              player.jolt(0.95);
              reflection.setEnabled(true);
              reflectionTime = 0.72;
            }
            if (!ctx.reducedStartle) audio.playClang(at);
            audio.playGroan(at, "the stall slams shut");
            audio.caption("get back to the corridor", at);
          }
        }
        if (reflectionTime > 0) {
          reflectionTime -= dt;
          reflection.setEnabled(inside && reflectionTime > 0);
          reflection.scaling.setAll(1 + (0.72 - reflectionTime) * 0.46);
        }
        const lift = Math.min(0.12, exposure * 0.027);
        water.position.y += (0.023 + lift - water.position.y) * Math.min(1, dt * 2.4);
        if (settling) {
          door.rotation.y = Math.min(
            0,
            door.rotation.y + dt * (reducedEffects || ctx.reducedStartle ? 1.8 : 14),
          );
        }
      },
      cleanup() {
        if (tiles && baseTiles && stainedTiles) {
          tiles.material = baseTiles;
          stainedTiles.dispose();
        }
        savedColors.forEach(([material, color]) => material.diffuseColor.copyFrom(color));
        mirrorMat.emissiveColor.copyFrom(savedMirror);
        lamp.emissiveColor.copyFrom(lampColor);
        light.diffuse.copyFrom(lightColor);
        light.intensity = lightIntensity;
        door.rotation.y = doorAngle;
        player.speedScale = previousSpeed;
        water.dispose();
        runnels.dispose();
        reflection.dispose();
        reflectionMat.dispose();
        reflectionImage.dispose();
        blood.dispose();
        stain.dispose();
        spill.dispose();
        streak.dispose();
      },
    };
  },
};
