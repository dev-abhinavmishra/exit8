/**
 * Inspection Loop 7 — the baseline concourse. Layout is fixed and learnable:
 * North Airlock → records wall → wayfinding → observation gallery → clinic
 * intake → service junction → South Airlock. ~55 m of corridor plus two
 * 5 m airlock vestibules.
 *
 * All geometry is procedural (600 mm grid); every anomaly-targetable piece
 * is named in the WorldRegistry.
 */
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointsCloudSystem } from "@babylonjs/core/Particles/pointsCloudSystem";
import type { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { Constants } from "@babylonjs/core/Engines/constants";
import type { CloudPoint } from "@babylonjs/core/Particles/cloudPoint";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { Material } from "@babylonjs/core/Materials/material";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { WorldRegistry } from "../registry";
import { buildMaterials, type MaterialSet } from "../materials/library";
import {
  buildEnvironmentTexture,
  buildTextureSet,
  loadTextureWithFallback,
  drawNote,
  makeBoardFace,
  makeFasciaBand,
  makeHelpFace,
  makeDecalFace,
  makePhoneFace,
  makeVendingFace,
  type TextureSet,
} from "./textures";
import { RngStream } from "../../game/state/rng";
import { SIGNS } from "../../data/signage";
import * as kit from "./kit";
import { buildScatter, type ScatterPool } from "./scatter";
import { buildAmbientWalker, type AmbientWalker } from "./ambientWalker";
import { buildCommuter, type Commuter } from "./commuter";
import { buildFixtures } from "./fixtures";
import { mergeStaticDressing } from "../merge";

function makeWallPlasterTexture(scene: Scene): Texture {
  const url = new URL("../../assets/wall-plaster-painted-pbr.webp", import.meta.url).href;
  return loadTextureWithFallback(scene, "tex.wall.plaster", url, "#a39e94", false);
}

/** Linear packed metal/roughness texture: dielectric plaster, varied matte roughness. */
function makeWallPlasterResponse(scene: Scene): Texture {
  const url = new URL("../../assets/wall-plaster-painted-response.webp", import.meta.url).href;
  const texture = loadTextureWithFallback(scene, "tex.wall.plaster.response", url, "#00ee00", false);
  texture.gammaSpace = false;
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

/** Fine tangent-space relief from the same plaster field as the color map. */
function makeWallPlasterNormal(scene: Scene): Texture {
  const url = new URL("../../assets/wall-plaster-painted-normal.webp", import.meta.url).href;
  const texture = loadTextureWithFallback(scene, "tex.wall.plaster.normal", url, "#8080ff", false);
  texture.gammaSpace = false;
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}

type ClothSection = { y: number; halfWidth: number };

/** Rounded, thin cloth shell with a changing hanging silhouette. */
function makeClothShell(
  name: string,
  sections: ClothSection[],
  thickness: number,
  scene: Scene,
  parent: TransformNode,
): Mesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const point = (face: number, row: number, col: number): number =>
    face * sections.length * 3 + row * 3 + col;
  for (let face = 0; face < 2; face++) {
    for (let row = 0; row < sections.length; row++) {
      const section = sections[row]!;
      for (let col = 0; col < 3; col++) {
        const centerBulge = col === 1 ? 0.004 : 0;
        const x = face === 0 ? -thickness / 2 - centerBulge : thickness / 2 + centerBulge;
        positions.push(x, section.y, (col - 1) * section.halfWidth);
        uvs.push(col / 2, row / (sections.length - 1));
      }
    }
  }
  for (let row = 0; row < sections.length - 1; row++) {
    for (let col = 0; col < 2; col++) {
      const a = point(0, row, col);
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      const back = point(1, row, col);
      indices.push(back, back + 1, back + 3, back + 1, back + 4, back + 3);
    }
    const frontLeft = point(0, row, 0);
    const backLeft = point(1, row, 0);
    indices.push(frontLeft, backLeft, frontLeft + 3, backLeft, backLeft + 3, frontLeft + 3);
    const frontRight = point(0, row, 2);
    const backRight = point(1, row, 2);
    indices.push(frontRight, frontRight + 3, backRight, backRight, frontRight + 3, backRight + 3);
  }
  const frontBottomLeft = point(0, 0, 0);
  const frontBottomRight = point(0, 0, 2);
  const backBottomLeft = point(1, 0, 0);
  const backBottomRight = point(1, 0, 2);
  indices.push(
    frontBottomLeft,
    frontBottomRight,
    backBottomLeft,
    frontBottomRight,
    backBottomRight,
    backBottomLeft,
  );
  const top = sections.length - 1;
  const frontTopLeft = point(0, top, 0);
  const frontTopRight = point(0, top, 2);
  const backTopLeft = point(1, top, 0);
  const backTopRight = point(1, top, 2);
  indices.push(frontTopLeft, backTopLeft, frontTopRight, frontTopRight, backTopLeft, backTopRight);
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.applyToMesh(mesh, false);
  mesh.parent = parent;
  return mesh;
}

export const LAYOUT = {
  // A 4.2 m public concourse gives two-way foot traffic room around the
  // tactile route and wall-mounted equipment while keeping a modular plan.
  corridor: { xHalf: 2.1, z0: 0, z1: 55, height: 3.0 },
  airlockWidth: 2.4,
  airlockDepth: 5,
  northAirlock: { z0: -5, z1: 0 },
  southAirlock: { z0: 55, z1: 60 },
  commitNorthZ: -2.8,
  commitSouthZ: 57.8,
  spawn: new Vector3(0, 0, -2.4),
  spawnYaw: 0, // facing +Z
  eyeHeight: 1.62,
} as const;

export interface DoorRig {
  frame: TransformNode;
  left: AbstractMesh;
  right: AbstractMesh;
  leftCollider: AbstractMesh;
  rightCollider: AbstractMesh;
  /** 0 = closed, 1 = open (driven by LoopManager each frame) */
  open01: number;
  target01: number;
}

export interface LightZone {
  name: string;
  point: PointLight;
  troffers: AbstractMesh[];
  /** fake volumetric shafts hanging under the troffers — die with them */
  shafts: TransformNode[];
  /** corridor z extents this zone covers (for passage-tracking anomalies) */
  z0: number;
  z1: number;
  /** zone color target for lighting anomalies */
  baseDiffuse: Color3;
  /** extra lights inside the zone's footprint (e.g. the machinery bay's
   *  bulkhead lamp) — every zone-dim path scales these with `point` */
  extraLights: PointLight[];
}

export interface ConcourseWorld {
  root: TransformNode;
  registry: WorldRegistry;
  materials: MaterialSet;
  textures: TextureSet;
  colliders: AbstractMesh[];
  doors: { northInner: DoorRig; southInner: DoorRig };
  zones: LightZone[];
  hemi: HemisphericLight;
  /** doorway.extra prebuilt hidden room */
  extraRoom: TransformNode;
  extraRoomSpill: PointLight;
  /** depth.mismatch prebuilt room — a gallery deeper than the wall allows */
  depthRoom: TransformNode;
  depthSpill: PointLight;
  /** clinic.staffed prebuilt intake room behind the shuttered counter */
  clinicAlcove: TransformNode;
  clinicLamp: PointLight;
  /** service.stairwell prebuilt stair throat behind the service door */
  serviceStair: TransformNode;
  serviceStairLamp: PointLight;
  condensationPatch: AbstractMesh;
  /** clock hands for the clock anomalies */
  clock: { hourPivot: TransformNode; minutePivot: TransformNode; face: AbstractMesh };
  /** footstep-emitter anchor list (positions the footstep synth reads) */
  anchors: {
    clock: Vector3;
    junctionMachine: Vector3;
    vents: Vector3[];
    /** troffer-row emitter points for the fluorescent hum */
    troffers: Vector3[];
    /** wall-mounted PA horn positions for the muffled announcements */
    paHorns: Vector3[];
    /** vending unit face — compressor-hum emitter point */
    vend: Vector3;
  };
  /** per-loop harmless scatter — refreshed on every rebaseline */
  scatter: ScatterPool;
  /** the baseline inspector figure — reset every rebaseline */
  ambientWalker: AmbientWalker;
  /** the baseline commuter on the mid-corridor bench — presence varies
   *  by loop; his habits are the learnable normal */
  commuter: Commuter;
  /** junction-machine extraction-fan speed (0..1+); anomalies throttle
   *  it — machine.silence ties it to observation, blackout kills it */
  fanSpeed: number;
  /** per-frame world tics that aren't anomaly-owned: the fan rotor */
  update(dt: number): void;
  /** Billboard dust is disabled; the low-intensity light-shaft motes carry the cue. */
  dust: ParticleSystem | null;
}

/** Late-bound detail materials — small shared surfaces, never registry-reached. */
let _hazardBandMat: StandardMaterial | null = null;
function hazardBandMaterial(scene: Scene): StandardMaterial {
  if (_hazardBandMat) return _hazardBandMat;
  const tex = new DynamicTexture("tex.hazardBand", { width: 512, height: 64 }, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  c.scale(2, 2);
  c.fillStyle = "#c79b27";
  c.fillRect(0, 0, 256, 32);
  c.fillStyle = "#1b1c1e";
  for (let x = -32; x < 256; x += 32) {
    c.beginPath();
    c.moveTo(x, 32);
    c.lineTo(x + 16, 32);
    c.lineTo(x + 32, 0);
    c.lineTo(x + 16, 0);
    c.closePath();
    c.fill();
  }
  tex.update();
  _hazardBandMat = new StandardMaterial("mat.hazardBand", scene);
  _hazardBandMat.diffuseTexture = tex;
  _hazardBandMat.specularColor = Color3.Black();
  _hazardBandMat.zOffset = -2;
  return _hazardBandMat;
}

let _cautionLabelMat: StandardMaterial | null = null;
function cautionLabelMaterial(scene: Scene): StandardMaterial {
  if (_cautionLabelMat) return _cautionLabelMat;
  const tex = new DynamicTexture("tex.cautionLabel", { width: 256, height: 192 }, scene, true);
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  c.fillStyle = "#e1b633";
  c.fillRect(0, 0, 256, 192);
  c.strokeStyle = "#262626";
  c.lineWidth = 7;
  c.strokeRect(4, 4, 248, 184);
  c.fillStyle = "#272727";
  c.beginPath();
  c.moveTo(128, 23);
  c.lineTo(169, 93);
  c.lineTo(87, 93);
  c.closePath();
  c.fill();
  c.fillStyle = "#f1df9a";
  c.font = "bold 46px Arial, sans-serif";
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText("!", 128, 70);
  c.fillStyle = "#202020";
  c.font = "bold 21px Arial, sans-serif";
  c.fillText("CAUTION", 128, 119);
  c.font = "bold 17px Arial, sans-serif";
  c.fillText("WET FLOOR", 128, 151);
  tex.update();
  _cautionLabelMat = new StandardMaterial("mat.cautionLabel", scene);
  _cautionLabelMat.diffuseTexture = tex;
  _cautionLabelMat.emissiveColor = new Color3(0.035, 0.03, 0.012);
  _cautionLabelMat.specularColor = new Color3(0.04, 0.035, 0.02);
  _cautionLabelMat.zOffset = -2;
  return _cautionLabelMat;
}

let _paperMat: StandardMaterial | null = null;
/** Xerox-paper notice sheets — a shared CWA memo texture, legible dim. */
function paperMaterial(scene: Scene): StandardMaterial {
  if (_paperMat) return _paperMat;
  const t = new DynamicTexture("tex.noticeSheet", { width: 192, height: 256 }, scene, true);
  drawNote(t, {
    title: "NIGHT ROTA — W/C 7",
    lines: [
      "SURVEY LOOP 7: 22:00–06:00",
      "FILE AT BOTH POINTS",
      "LOG ALL DIVERGENCES",
      "GALLERY: NO ENTRY",
      "LIFT S-2: OUT OF SERVICE",
      "REPORT TO DESK 4",
    ],
  });
  _paperMat = new StandardMaterial("mat.paper", scene);
  _paperMat.diffuseTexture = t;
  // Paper is lit by nearby fixtures. Emitting the page texture erased the
  // cork board around the notes and made this wall read as a lightbox.
  _paperMat.emissiveColor = Color3.Black();
  _paperMat.specularColor = new Color3(0.02, 0.02, 0.02);
  _paperMat.zOffset = -2;
  return _paperMat;
}

let _doorGlassMat: StandardMaterial | null = null;
function doorGlassMaterial(scene: Scene): StandardMaterial {
  if (_doorGlassMat) return _doorGlassMat;
  _doorGlassMat = new StandardMaterial("mat.doorGlass", scene);
  _doorGlassMat.diffuseColor = new Color3(0.05, 0.066, 0.078);
  // low specular — the panes otherwise catch a white slab of glare that
  // reads as a lit window from any distance
  _doorGlassMat.specularColor = new Color3(0.06, 0.07, 0.08);
  _doorGlassMat.emissiveColor = new Color3(0.008, 0.012, 0.016);
  // wired panes are translucent — the dressed, lit vestibule reads
  // dimly through the glass so the doors have real depth
  _doorGlassMat.alpha = 0.42;
  return _doorGlassMat;
}

function buildAirlock(
  side: "north" | "south",
  scene: Scene,
  mats: MaterialSet,
  registry: WorldRegistry,
  root: TransformNode,
  colliders: AbstractMesh[],
): DoorRig {
  const z0 = side === "north" ? LAYOUT.northAirlock.z0 : LAYOUT.southAirlock.z0;
  const z1 = side === "north" ? LAYOUT.northAirlock.z1 : LAYOUT.southAirlock.z1;
  const w = LAYOUT.airlockWidth;
  const h = LAYOUT.corridor.height;
  const zc = (z0 + z1) / 2;
  const doorCenterZ = zc + 0.7;
  const dsx = side === "north" ? -1 : 1;
  const sideDoorWidth = 0.84;
  const sideDoorHeight = 2.04;
  const sideDoorOpeningHalf = 0.47;
  const doorOpenZ0 = doorCenterZ - sideDoorOpeningHalf;
  const doorOpenZ1 = doorCenterZ + sideDoorOpeningHalf;

  const al = new TransformNode(`airlock.${side}`, scene);
  al.parent = root;

  // Wall-panel UVs are authored on an 8 × 2.4 m module. The cut-down
  // pieces around the sliding-door opening need a crop proportional to
  // their world dimensions; default box UVs stretch the full weathered
  // atlas into a wood-like smear across the lintel and side returns.
  const fitWallPanelUv = (mesh: AbstractMesh, width: number, height: number, uOffset = 0): void => {
    const uvs = mesh.getVerticesData(VertexBuffer.UVKind);
    if (!uvs) return;
    const uScale = width / (1.2 * 8);
    const vScale = height / (1.2 * 2);
    for (let i = 0; i < uvs.length; i += 2) {
      uvs[i] = uvs[i]! * uScale + uOffset;
      uvs[i + 1] = uvs[i + 1]! * vScale;
    }
    mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
  };

  // floor / ceiling
  const floor = kit.box(`al.${side}.floor`, w, 0.1, z1 - z0, mats.concrete, scene, al);
  floor.position = new Vector3(0, -0.05, zc);
  const ceil = kit.box(`al.${side}.ceiling`, w, 0.1, z1 - z0, mats.ceiling, scene, al);
  ceil.position = new Vector3(0, h + 0.05, zc);

  // The suspended ceiling continues through the vestibule instead of
  // ending at the airlock threshold. Use the same 600 mm mineral-fibre
  // module, with a galvanized perimeter angle against the wall lining.
  for (let z = z0 + 0.6; z < z1; z += 0.6) {
    const tee = kit.box(
      `dress.ceilseam.al.${side}.${z.toFixed(2)}`,
      w - 0.08,
      0.018,
      0.025,
      mats.steel,
      scene,
      al,
    );
    tee.position = new Vector3(0, h - 0.006, z);
  }
  for (const x of [-0.6, 0, 0.6]) {
    const runner = kit.box(
      `dress.ceilrail.al.${side}.${x}`,
      0.025,
      0.018,
      z1 - z0 - 0.06,
      mats.steel,
      scene,
      al,
    );
    runner.position = new Vector3(x, h - 0.006, zc);
  }
  for (const sx of [-1, 1] as const) {
    const angle = kit.box(
      `dress.ceilperim.al.${side}.${sx}`,
      0.1,
      0.025,
      z1 - z0 - 0.06,
      mats.steel,
      scene,
      al,
    );
    angle.position = new Vector3(sx * (w / 2 - 0.05), h - 0.014, zc);
    const returnLip = kit.box(
      `dress.ceilperim.al.lip.${side}.${sx}`,
      0.02,
      0.055,
      z1 - z0 - 0.06,
      mats.steel,
      scene,
      al,
    );
    returnLip.position = new Vector3(sx * (w / 2 - 0.07), h - 0.043, zc);
  }

  // walls (x = ±w/2)
  for (const sx of [-1, 1]) {
    const addWallSegment = (name: string, start: number, end: number, bottom: number, top: number): void => {
      const segmentLength = end - start;
      const segmentHeight = top - bottom;
      if (segmentLength <= 0 || segmentHeight <= 0) return;
      const wall = kit.box(name, 0.12, segmentHeight, segmentLength, mats.wallPanel, scene, al);
      wall.position = new Vector3(sx * (w / 2), (bottom + top) / 2, (start + end) / 2);
      // Preserve the shared 600 × 300 mm ceramic module and its phase on
      // both sides of the real staff-door opening.
      fitWallPanelUv(wall, segmentLength, segmentHeight, (start - z0) / (1.2 * 8));
      colliders.push(
        kit.collider(`${name}Col`, 0.12, segmentHeight, segmentLength, wall.position.clone(), scene, al),
      );
    };

    if (sx === dsx) {
      addWallSegment(`dress.al.wall.${side}.${sx}.near`, z0, doorOpenZ0, 0, h);
      addWallSegment(`dress.al.wall.${side}.${sx}.far`, doorOpenZ1, z1, 0, h);
      addWallSegment(`dress.al.wall.${side}.${sx}.header`, doorOpenZ0, doorOpenZ1, sideDoorHeight, h);
    } else {
      addWallSegment(`dress.al.wall.${side}.${sx}`, z0, z1, 0, h);
    }
  }

  // outer end cap (sealed — the loop never truly exits)
  const endZ = side === "north" ? z0 : z1;
  const cap = kit.box(`al.${side}.cap`, w, h, 0.12, mats.steel, scene, al);
  cap.position = new Vector3(0, h / 2, endZ);
  registry.register(`al.${side}.cap`, cap);
  colliders.push(kit.collider(`al.${side}.capCol`, w, h, 0.12, cap.position.clone(), scene, al));

  // cap face dressing — the wall every player walks toward to commit.
  // Parented to the cap mesh so airlock.breach hides it with the slab.
  const capFace = side === "north" ? 0.065 : -0.065;
  const capRot = side === "north" ? Math.PI : 0;
  const band = kit.plane(`al.${side}.cap.hazard`, w - 0.24, 0.2, hazardBandMaterial(scene), scene);
  band.parent = cap;
  band.position = new Vector3(0, 0.95 - h / 2, capFace);
  band.rotation.y = capRot;
  const plaqueMat = mats.sign.get("sign.cap.plaque");
  if (!plaqueMat) throw new Error("missing sign material: sign.cap.plaque");
  const plaque = kit.plane(`al.${side}.cap.plaque`, 0.9, 0.28, plaqueMat, scene);
  plaque.parent = cap;
  plaque.position = new Vector3(0, 2.32 - h / 2, capFace);
  plaque.rotation.y = capRot;
  if (side === "south") {
    // pass counter — repainted each loop; sits on the commit-side cap
    // face where you read it walking up to file "route clear"
    const attemptMat = mats.sign.get("sign.attempt");
    if (!attemptMat) throw new Error("missing sign material: sign.attempt");
    const attempt = kit.plane(`al.${side}.cap.attempt`, 0.7, 0.22, attemptMat, scene);
    attempt.parent = cap;
    attempt.position = new Vector3(0, 1.55 - h / 2, capFace);
    attempt.rotation.y = capRot;
    // corridor-side counter — beside the south mouth where you read it
    // walking up to file; shares the repainted material so the two
    // plates can never disagree (cap-side one is only seen open)
    const face = kit.plane(`al.${side}.cap.attempt.face`, 0.46, 0.15, attemptMat, scene);
    face.parent = root;
    face.position = new Vector3(-LAYOUT.corridor.xHalf + 0.26, 1.72, 54.93);
    registry.register("sign.attempt.face", face);
    const faceBez = kit.box(`dress.passbez.${side}`, 0.5, 0.19, 0.015, mats.steel, scene, root);
    faceBez.position = new Vector3(-LAYOUT.corridor.xHalf + 0.26, 1.72, 54.945);
    // the same count at the north mouth — one shared texture, so the
    // plates can never disagree (the north cap plate only shows open)
    const faceN = kit.plane("al.north.cap.attempt.face", 0.46, 0.15, attemptMat, scene);
    faceN.parent = root;
    faceN.position = new Vector3(-LAYOUT.corridor.xHalf + 0.26, 1.72, 1.0);
    faceN.rotation.y = Math.PI;
    registry.register("sign.attempt.face.n", faceN);
    const bezN = kit.box("dress.passbez.n", 0.5, 0.19, 0.015, mats.steel, scene, root);
    bezN.position = new Vector3(-LAYOUT.corridor.xHalf + 0.26, 1.72, 1.015);
  }
  for (const [bx, btag] of [
    [-w / 2 + 0.16, "l"],
    [w / 2 - 0.16, "r"],
  ] as const) {
    const bolt = kit.box(`al.${side}.cap.bolt.${btag}`, 0.04, 0.04, 0.02, mats.rubber, scene);
    bolt.parent = cap;
    bolt.position = new Vector3(bx, 2.32 - h / 2, capFace);
  }

  // ribbed runner mat just inside the inner door — the entrance detail
  // every service vestibule has
  const matZ = side === "north" ? z1 - 0.9 : z0 + 0.9;
  const rmat = kit.box(`dress.floormat.${side}`, w - 0.4, 0.02, 1.5, mats.rubber, scene, al);
  rmat.position = new Vector3(0, 0.012, matZ);
  const runnerRibs: { x: number; y: number; z: number; w: number; h: number; d: number }[] = [];
  const runnerWidth = w - 0.4;
  for (let x = -runnerWidth / 2 + 0.075; x <= runnerWidth / 2 - 0.075; x += 0.09) {
    runnerRibs.push({ x, y: 0.0265, z: matZ, w: 0.035, h: 0.009, d: 1.42 });
  }
  // Molded transverse ridges keep grit underfoot. A subtly lighter rubber
  // compound lets the relief catch the airlock light instead of disappearing
  // into the nearly black base at normal viewing distance. One static batch
  // keeps the added geometry to a single draw call per vestibule.
  const runnerRibRubber = mats.rubber.clone(`mat.runnerRubber.${side}`) as StandardMaterial;
  runnerRibRubber.diffuseColor = new Color3(0.052, 0.05, 0.048);
  runnerRibRubber.specularColor = new Color3(0.028, 0.027, 0.026);
  kit.boxBatch(`dress.floormat.${side}.ribs`, runnerRibs, runnerRibRubber, scene, al);

  // commit stripe on the floor at the commit plane
  const stripeZ = side === "north" ? LAYOUT.commitNorthZ : LAYOUT.commitSouthZ;
  const stripe = kit.box(`al.${side}.commitStripe`, w - 0.3, 0.012, 0.18, mats.commitmentStripe, scene, al);
  stripe.position = new Vector3(0, 0.006, stripeZ);
  registry.register(`al.${side}.commitStripe`, stripe);

  // inner sliding door at the corridor mouth (z1 for north, z0 for south)
  const doorZ = side === "north" ? z1 : z0;
  const doorNode = new TransformNode(`door.${side}.inner`, scene);
  doorNode.parent = al;
  doorNode.position = new Vector3(0, 0, doorZ);
  const d = kit.slidingDoor(`door.${side}.inner`, w, h - 0.35, mats, scene, doorNode, registry);
  // leaf hardware — parented to each leaf so it rides the slide
  const leafH = h - 0.35;
  const faceZ = side === "north" ? 0.062 : -0.062; // corridor-facing leaf surface
  const glass = doorGlassMaterial(scene);
  for (const [leaf, edgeSign, tag] of [
    [d.left, 1, "L"],
    [d.right, -1, "R"],
  ] as const) {
    for (const f of [faceZ, -faceZ]) {
      const handle = kit.box(
        `door.${side}.inner.${tag}.handle.${f > 0 ? "c" : "a"}`,
        0.035,
        0.48,
        0.045,
        mats.steel,
        scene,
      );
      handle.parent = leaf;
      handle.position = new Vector3(edgeSign * (w / 4 - 0.14), 1.05 - leafH / 2, f);
    }
    const kick = kit.box(`door.${side}.inner.${tag}.kick`, w / 2 - 0.06, 0.22, 0.012, mats.steel, scene);
    kick.parent = leaf;
    kick.position = new Vector3(0, 0.17 - leafH / 2, faceZ);
    const win = kit.box(`door.${side}.inner.${tag}.win`, 0.22, 0.4, 0.12, glass, scene);
    win.parent = leaf;
    win.position = new Vector3(0, 1.72 - leafH / 2, 0);
    // wired glass — the faint criss-cross laminate inside safety panes
    for (const [mx, mtag] of [
      [-0.06, "l"],
      [0.06, "r"],
    ] as const) {
      const mesh = kit.box(
        `door.${side}.inner.${tag}.winmesh.v.${mtag}`,
        0.006,
        0.38,
        0.004,
        mats.rubber,
        scene,
      );
      mesh.parent = leaf;
      mesh.position = new Vector3(mx, 1.72 - leafH / 2, faceZ);
    }
    const meshH = kit.box(`door.${side}.inner.${tag}.winmesh.h`, 0.2, 0.006, 0.004, mats.rubber, scene);
    meshH.parent = leaf;
    meshH.position = new Vector3(0, 1.72 - leafH / 2, faceZ);
  }
  // overhead guide track the leaves ride — the rail line above the
  // doorway is what sells these as sliding doors
  const track = kit.box(`door.${side}.track`, w, 0.06, 0.1, mats.steel, scene);
  track.parent = doorNode;
  track.position = new Vector3(0, leafH + 0.04, 0);

  // airlock status dome over the mouth — shifts amber→teal with the
  // door cycle (driven from loopManager's door-slide block); reads as
  // the "doors are live" cue from the corridor
  const domeMat = new StandardMaterial(`mat.statusdome.${side}`, scene);
  domeMat.disableLighting = true;
  domeMat.emissiveColor = new Color3(1.0, 0.55, 0.15);
  const domeHousing = kit.box(`al.${side}.statusdome.housing`, 0.16, 0.12, 0.05, mats.steel, scene);
  domeHousing.parent = doorNode;
  domeHousing.position = new Vector3(0, leafH + 0.16, faceZ * 0.6);
  const statusDome = kit.box(`al.${side}.statusdome`, 0.11, 0.085, 0.045, domeMat, scene);
  statusDome.parent = doorNode;
  statusDome.position = new Vector3(0, leafH + 0.15, faceZ * 0.6 + (faceZ > 0 ? 0.024 : -0.024));
  registry.register(`al.${side}.statusdome`, statusDome);

  const lc = kit.collider(
    `door.${side}.inner.colL`,
    w / 2,
    h,
    0.1,
    new Vector3(-w / 4, h / 2, 0),
    scene,
    doorNode,
  );
  const rc = kit.collider(
    `door.${side}.inner.colR`,
    w / 2,
    h,
    0.1,
    new Vector3(w / 4, h / 2, 0),
    scene,
    doorNode,
  );

  // wall band above/beside the inner door (corridor is wider than airlock)
  const halfGap = (LAYOUT.corridor.xHalf - w / 2) * 2;
  if (halfGap > 0) {
    for (const sx of [-1, 1]) {
      const filler = kit.box(
        `al.${side}.filler.${sx}`,
        halfGap / 2 + 0.12,
        h,
        0.12,
        mats.wallPanel,
        scene,
        al,
      );
      filler.position = new Vector3(sx * (w / 2 + halfGap / 4), h / 2, doorZ);
      fitWallPanelUv(filler, halfGap / 2 + 0.12, h);
      colliders.push(
        kit.collider(`al.${side}.fillerCol.${sx}`, halfGap / 2, h, 0.12, filler.position.clone(), scene, al),
      );
    }
  }
  const header = kit.box(`al.${side}.header`, w + halfGap + 0.24, 0.35, 0.12, mats.wallPanel, scene, al);
  header.position = new Vector3(0, h - 0.175, doorZ);
  fitWallPanelUv(header, w + halfGap + 0.24, 0.35);
  colliders.push(
    kit.collider(`al.${side}.headerCol`, w + halfGap, 0.35, 0.12, header.position.clone(), scene, al),
  );

  // terminal screen on the east wall of the airlock — a mounted monitor:
  // steel housing + bezel lip behind the screen, status LED below.
  // Housing is NOT a terminal child so terminal.black darks only the screen.
  const housing = kit.box(`dress.term.${side}.housing`, 0.05, 0.52, 0.95, mats.steel, scene, al);
  housing.position = new Vector3(-w / 2 + 0.04, 1.55, zc);
  const led = kit.box(`dress.term.${side}.led`, 0.02, 0.02, 0.05, mats.trofferLit, scene, al);
  led.position = new Vector3(-w / 2 + 0.07, 1.28, zc + 0.36);
  const term = kit.plane(`al.${side}.terminal`, 0.85, 0.42, mats.terminal, scene, al);
  term.position = new Vector3(-w / 2 + 0.07, 1.55, zc);
  // west airlock wall faces +x into the vestibule — plane front (−z)
  // needs −π/2 to face the room (was +π/2: the screen faced the wall)
  term.rotation.y = -Math.PI / 2;
  registry.register(`al.${side}.terminal`, term);

  // sign above inner door, facing into the corridor — the two commit
  // ends read as a designed pair: FILE ROUTE CLEAR south, FILE
  // DIVERGENCE north, arrows mirroring each other
  const above = kit.wallSign(
    side === "north" ? "sign.diverge.north" : "sign.exit.south",
    mats,
    scene,
    al,
    registry,
    1.3,
    0.4,
  );
  above.position = new Vector3(0, h - 0.55, doorZ + (side === "north" ? 0.08 : -0.08));
  // planes' front faces point -z at y=0: the south sign must face the
  // corridor approach (north, -z => 0); the north sign faces south, +z
  above.rotation.y = side === "north" ? Math.PI : 0;

  // interior dressing — the vestibule is a room you stand inside twice per
  // loop; merge-prefixed pieces fold into the corridor's static batches.
  for (const sx of [-1, 1]) {
    const wallFaceX = w / 2 - 0.06;
    const trimStart = z0 + 0.05;
    const trimEnd = z1 - 0.05;
    const baseSpans: [number, number][] =
      sx === dsx
        ? [
            [trimStart, Math.max(trimStart, doorOpenZ0)],
            [Math.min(trimEnd, doorOpenZ1), trimEnd],
          ]
        : [[trimStart, trimEnd]];
    let piece = 0;
    for (const [spanStart, spanEnd] of baseSpans) {
      for (let pieceStart = spanStart; pieceStart < spanEnd; piece++) {
        const pieceEnd = Math.min(pieceStart + 1.2, spanEnd);
        const joint = pieceEnd < spanEnd ? 0.002 : 0;
        const length = pieceEnd - pieceStart - joint;
        const pieceZ = pieceStart + length / 2;
        const base = kit.box(
          `baseboard.al.${side}.${sx}.${piece}`,
          0.012,
          0.1,
          length,
          mats.skirting,
          scene,
          al,
        );
        base.position = new Vector3(sx * (wallFaceX - 0.006), 0.05, pieceZ);
        const toe = kit.box(
          `baseboard.al.toe.${side}.${sx}.${piece}`,
          0.028,
          0.018,
          length,
          mats.skirting,
          scene,
          al,
        );
        toe.position = new Vector3(sx * (wallFaceX - 0.014), 0.009, pieceZ);
        pieceStart = pieceEnd;
      }
    }
    const aoSpans: [number, number][] =
      sx === dsx
        ? [
            [z0, doorOpenZ0],
            [doorOpenZ1, z1],
          ]
        : [[z0, z1]];
    for (const [aoStart, aoEnd] of aoSpans) {
      const ao = kit.plane(`dress.ao.al.${side}.${sx}.${aoStart}`, aoEnd - aoStart, 0.4, mats.aoStrip, scene);
      ao.parent = al;
      ao.position = new Vector3((sx * (w - 0.13)) / 2, 0.24, (aoStart + aoEnd) / 2);
      ao.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    }
    // Narrow recessed joints follow the 1.2 m tile-panel grid. Keep them
    // flush to the wall and clear of the side-door frame instead of using
    // broad black bars that appeared to float in front of the lining.
    for (let wz = z0 + 1.2, i = 0; wz < z1 - 0.3; wz += 1.2) {
      if (sx === dsx && Math.abs(wz - doorCenterZ) < 0.55) continue;
      if (sx === -1 && Math.abs(wz - zc) < 0.55) continue;
      const ws = kit.box(
        `dress.wseam.al.${side}.${sx}.${i++}`,
        0.004,
        h - 0.12,
        0.008,
        mats.rubber,
        scene,
        al,
      );
      ws.position = new Vector3(sx * (w / 2 - 0.062), h / 2, wz);
    }
  }
  const conduit = kit.box(`dress.conduit.al.${side}`, 0.04, 0.04, z1 - z0 - 0.2, mats.steel, scene, al);
  conduit.position = new Vector3(w / 2 - 0.14, 2.62, zc);
  // Pressed steel frame finishes the cut edges around the closed staff leaf.
  const frameX = (dsx * (w - 0.1)) / 2;
  for (const [framePart, y, z, width, height, depth] of [
    ["jamb.near", sideDoorHeight / 2, doorCenterZ - 0.4375, 0.055, sideDoorHeight, 0.065],
    ["jamb.far", sideDoorHeight / 2, doorCenterZ + 0.4375, 0.055, sideDoorHeight, 0.065],
    ["head", sideDoorHeight + 0.0325, doorCenterZ, 0.055, 0.065, sideDoorWidth + 0.1],
  ] as const) {
    const framePartMesh = kit.box(
      `dress.dframe.sdoor.${side}.${framePart}`,
      width,
      height,
      depth,
      mats.steel,
      scene,
      al,
    );
    framePartMesh.position = new Vector3(frameX, y, z);
  }
  const dpanel = kit.roundedBox(
    `sdoor.${side}.panel`,
    sideDoorWidth,
    sideDoorHeight,
    0.05,
    mats.door,
    scene,
    al,
    5,
  );
  dpanel.position = new Vector3((dsx * (w - 0.18)) / 2, sideDoorHeight / 2, doorCenterZ);
  dpanel.rotation.y = dsx < 0 ? -Math.PI / 2 : Math.PI / 2;
  registry.register(`sdoor.${side}.panel`, dpanel);
  colliders.push(
    kit.collider(
      `sdoor.${side}.panelCol`,
      sideDoorWidth,
      sideDoorHeight,
      0.08,
      Vector3.Zero(),
      scene,
      dpanel,
    ),
  );
  const threshold = kit.box(
    `dress.dframe.sdoor.${side}.threshold`,
    0.12,
    0.012,
    sideDoorOpeningHalf * 2,
    mats.steel,
    scene,
    al,
  );
  threshold.position = new Vector3(dsx * (w / 2), 0.006, doorCenterZ);
  // Leaf furniture rides the actual slab when staff.door.ajar swings it.
  for (const face of [-1, 1]) {
    const dhandle = kit.box(`dress.sdoor.${side}.handle.${face}`, 0.14, 0.03, 0.035, mats.steel, scene, al);
    dhandle.parent = dpanel;
    dhandle.position = new Vector3(-dsx * 0.32, -0.03, face * 0.034);
  }
  const dplaque = kit.box(`dress.sdoor.${side}.plaque`, 0.34, 0.12, 0.014, mats.steel, scene, al);
  dplaque.parent = dpanel;
  dplaque.position = new Vector3(0, 0.67, 0.033);
  // Three visible butt hinges and a surface closer locate the moving leaf
  // against the frame. Keep these as separate meshes so close lighting gives
  // their edges a distinct highlight from the painted door face.
  for (const [index, y] of [0.22, 1.02, 1.82].entries()) {
    const hingeY = y - sideDoorHeight / 2;
    const hinge = kit.box(
      `dress.sdoor.${side}.hinge.${index}`,
      0.07,
      0.105,
      0.012,
      mats.steel,
      scene,
      dpanel,
    );
    hinge.position = new Vector3(-dsx * 0.37, hingeY, 0.032);
    const knuckle = kit.box(
      `dress.sdoor.${side}.hingePin.${index}`,
      0.018,
      0.11,
      0.02,
      mats.steel,
      scene,
      dpanel,
    );
    knuckle.position = new Vector3(-dsx * 0.37, hingeY, 0.04);
  }
  const closer = kit.box(`dress.sdoor.${side}.closer`, 0.22, 0.055, 0.075, mats.steel, scene, al);
  closer.position = new Vector3(frameX, 2.04, doorCenterZ + 0.22);
  const closerArm = kit.box(`dress.sdoor.${side}.closerArm`, 0.34, 0.025, 0.025, mats.steel, scene, dpanel);
  closerArm.position = new Vector3(-dsx * 0.18, 0.99, 0.035);
  for (let i = 0; i < 3; i++) {
    const sz = z0 + ((z1 - z0) / 4) * (i + 1);
    const seam = kit.box(`dress.seam.al.${side}.${i}`, w - 0.15, 0.002, 0.008, mats.rubber, scene, al);
    seam.position = new Vector3(0, 0.001, sz);
  }
  const drain = kit.box(`dress.drain.al.${side}`, 0.3, 0.016, 0.5, mats.steel, scene, al);
  drain.position = new Vector3(0.6, 0.008, zc + (side === "north" ? -1.4 : 1.4));
  // bulkhead lamp over the inner door on the vestibule side
  const bulk = kit.box(`al.${side}.bulkhead`, 0.3, 0.09, 0.07, mats.trofferLit, scene, al);
  bulk.position = new Vector3(w / 2 - 0.12, 2.7, doorZ + (side === "north" ? -0.55 : 0.55));
  // dome camera watching the vestibule — stem + tinted hemisphere
  const domeStem = kit.box(`dress.dome.${side}.stem`, 0.03, 0.1, 0.03, mats.steel, scene, al);
  domeStem.position = new Vector3(-w / 2 + 0.3, h - 0.05, zc + (side === "north" ? -1.0 : 1.0));
  const dome = CreateSphere(`dress.dome.${side}.ball`, { diameter: 0.16, segments: 8 }, scene);
  dome.material = mats.rubber;
  dome.parent = al;
  dome.scaling.y = 0.6;
  dome.position = new Vector3(-w / 2 + 0.3, h - 0.14, zc + (side === "north" ? -1.0 : 1.0));

  return {
    frame: doorNode,
    left: d.left,
    right: d.right,
    leftCollider: lc,
    rightCollider: rc,
    open01: 0,
    target01: 0,
  };
}

export function buildConcourse(
  scene: Scene,
  runSeed: string,
  opts: { reducedMotion?: boolean } = {},
): ConcourseWorld {
  const registry = new WorldRegistry();
  const dressRng = new RngStream("loop.dressing", runSeed);
  const tex = buildTextureSet(scene, dressRng, SIGNS);
  const mats = buildMaterials(scene, tex);
  // procedural IBL — without it every environmentIntensity is a no-op
  // and metals go black anywhere the point lights don't reach
  scene.environmentTexture = buildEnvironmentTexture(scene);
  kit.setFrameMaterial(mats.steel);

  // The clinic was retiled during a later refurbishment; the service
  // return keeps the warmer, older ceramic. Share the same glazed atlas and
  // relief while letting the physical finishes carry their own color drift.
  const clinicWall = mats.wallPanel.clone("mat.wallPanel.clinic");
  clinicWall.albedoColor = new Color3(0.94, 0.98, 1.0);
  const serviceWall = mats.wallPanel.clone("mat.wallPanel.service");
  serviceWall.albedoColor = new Color3(0.94, 0.92, 0.88);
  // A durable glazed-tile splash zone sits below painted, lightly textured
  // concrete. Repeat the plaster relief over broad wall panels instead of
  // stretching its grain across the full concourse length.
  const wallPlaster = mats.concrete.clone("mat.wall.plaster");
  wallPlaster.albedoColor = Color3.White();
  wallPlaster.albedoTexture = makeWallPlasterTexture(scene);
  wallPlaster.metallicTexture = makeWallPlasterResponse(scene);
  wallPlaster.useRoughnessFromMetallicTextureGreen = true;
  wallPlaster.metallic = 0;
  wallPlaster.bumpTexture = makeWallPlasterNormal(scene);
  wallPlaster.bumpTexture.level = 0.42;
  wallPlaster.roughness = 0.95;
  wallPlaster.environmentIntensity = 0.3;
  // Exposed structural piers keep their poured-concrete finish instead of
  // inheriting the surrounding repainted wall coat. One physical texture
  // repeat per face gives the larger aggregate a believable construction
  // scale on the narrow pier sections.
  const pierConcrete = mats.concrete.clone("mat.structure.pier.concrete");
  const pierAlbedo = tex.concrete.clone() as Texture;
  pierAlbedo.uScale = 1.2;
  pierAlbedo.vScale = 1.2;
  pierConcrete.albedoTexture = pierAlbedo;
  const pierBump = tex.concreteBump.clone() as Texture;
  pierBump.uScale = 1.2;
  pierBump.vScale = 1.2;
  pierConcrete.bumpTexture = pierBump;
  pierConcrete.albedoColor = Color3.White();
  pierConcrete.roughness = 0.92;
  pierConcrete.environmentIntensity = 0.22;
  // Low enamelled steel guards protect column bases from cleaning carts.
  // The old 160–420 mm black bands dominated each shaft and read as rubber
  // plinths; this subdued coating keeps a real, durable edge at floor level.
  const structureKick = mats.servicePanel.clone("mat.structure.kick");
  structureKick.albedoColor = new Color3(0.38, 0.39, 0.38);
  structureKick.metallic = 0.12;
  structureKick.roughness = 0.78;
  structureKick.environmentIntensity = 0.48;
  const clinicWallCourse = mats.wallCourse.clone("mat.wallCourse.clinic");
  clinicWallCourse.albedoColor = new Color3(0.94, 0.98, 1.0);
  const serviceWallCourse = mats.wallCourse.clone("mat.wallCourse.service");
  serviceWallCourse.albedoColor = new Color3(0.94, 0.92, 0.88);

  const root = new TransformNode("world", scene);
  const colliders: AbstractMesh[] = [];
  const C = LAYOUT.corridor;
  const ductX = 0;
  const ductWidth = 0.44;
  const ductHeight = 0.32;
  const ductY = 2.78;
  const sprinklerBranchY = 3.12;
  const fireMainX = C.xHalf - 0.25;
  // Run the standpipe above wall-mounted labels but below the suspended
  // ceiling. Sprinkler laterals tee upward from this service band.
  const fireMainY = 2.82;
  const trofferRows = [-0.9, 0.9] as const;
  const len = C.z1 - C.z0;
  const zc = (C.z0 + C.z1) / 2;
  const groundContact = (
    name: string,
    x: number,
    z: number,
    width: number,
    depth: number,
    parent: TransformNode = root,
  ): AbstractMesh => {
    const shadow = kit.plane(name, width, depth, mats.contactShadow, scene, parent);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position = new Vector3(x, 0.006, z);
    return shadow;
  };

  // S-2 machinery bay — a real recess in the west wall, z 46.2–49.4,
  // 1.15 m deep. Every wall run / trim strip / collider that used to
  // cross this stretch splits around the mouth.
  const BAY_Z0 = 46.2;
  const BAY_Z1 = 49.4;
  const ARCH_Z0 = 21.4; // archives door bay in the records bank
  const ARCH_Z1 = 22.8;
  const SR_Z0 = 39.2; // staff room doorway, east clinic stretch
  const SR_Z1 = 40.6;
  const BAY_DEPTH = 1.15;
  const BAY_ZC = (BAY_Z0 + BAY_Z1) / 2;
  // S-2 lift lobby — east-wall alcove around the sealed lift (z≈49.5);
  // the doors sit recessed behind a lit lobby face, a real shaft throat
  // behind them for lift.arrives to open onto
  const LOB_Z0 = 48.4;
  // gallery staff door bay — the glass run splits around it and the
  // leaf's own collider owns the doorway until an anomaly opens it
  const GDOOR_Z0 = 27.5;
  const GDOOR_Z1 = 28.7;
  const LOB_Z1 = 50.6;
  const LOB_DEPTH = 0.55;
  const LOB_ZC = (LOB_Z0 + LOB_Z1) / 2;
  const SHAFT_DEPTH = 0.5;
  // staff washroom — a third real doorway on the east wall, z 18.2–19.2;
  // the leaf stands ajar so the room is enterable every loop
  const WASH_Z0 = 18.2;
  const WASH_Z1 = 19.2;
  const WASH_ZC = (WASH_Z0 + WASH_Z1) / 2;
  const WASH_DEPTH = 2.25; // interior back wall at xHalf + WASH_DEPTH

  // ─── shell ───────────────────────────────────────────────────────
  // Lay the main hall as one mesh with independent UVs for each 1 m stone
  // module. Four-by-four atlas cells vary aggregate orientation and tone,
  // avoiding the obvious single-texture repetition of the 55 m run.
  const floorWidth = C.xHalf * 2 + 0.3;
  const drainStart = C.z0 + 0.4;
  const sumpLength = 0.3;
  const drainEnd = C.z1 - 0.4 - sumpLength;
  const drainOpeningEnd = C.z1 - 0.4;
  const drainX = -(C.xHalf - 0.17);
  const drainHalfWidth = 0.12;
  const floorColumns = 4;
  const floorRows = Math.ceil(len);
  const floorSectionLength = 8;
  const floorBatches: {
    positions: number[];
    uvs: number[];
    colors: number[];
    indices: number[];
  }[] = [];
  const floorLayout = new RngStream("loop.dressing", runSeed, "floor-tile-layout");
  const floorBatch = new RngStream("loop.dressing", runSeed, "floor-stone-batches");
  const atlasInset = 0.001;
  for (let row = 0; row < floorRows; row++) {
    const sectionIndex = Math.floor(row / floorSectionLength);
    const batch =
      floorBatches[sectionIndex] ??
      (floorBatches[sectionIndex] = { positions: [], uvs: [], colors: [], indices: [] });
    for (let col = 0; col < floorColumns; col++) {
      const tile = floorLayout.int(0, 16);
      const atlasX = tile % 4;
      const atlasY = Math.floor(tile / 4);
      const u0 = atlasX / 4 + atlasInset;
      const u1 = (atlasX + 1) / 4 - atlasInset;
      const v0 = atlasY / 4 + atlasInset;
      const v1 = (atlasY + 1) / 4 - atlasInset;
      // Individual terrazzo slabs vary slightly by aggregate lot and age.
      // Keep the tint very restrained so the random atlas cells remain the
      // source of visible grain, while the floor stops reading as a single
      // perfectly uniform print across the full hall.
      const stoneTone = floorBatch.range(0.955, 1.025);
      const stoneWarmth = floorBatch.range(-0.012, 0.012);
      const x0 = -floorWidth / 2 + (col / floorColumns) * floorWidth;
      const x1 = -floorWidth / 2 + ((col + 1) / floorColumns) * floorWidth;
      const z0 = C.z0 + row;
      const z1 = Math.min(C.z1, z0 + 1);
      const appendTile = (xa: number, xb: number, za: number, zb: number) => {
        if (xb <= xa || zb <= za) return;
        // Separate each honed slab with a 5 mm joint and a shallow bevel.
        // The lower perimeter sits close to the substrate; the inset face
        // rises 7 mm, enough to catch grazing light without looking like a
        // raised tile floor. All panels remain in the existing section mesh.
        const joint = 0.005;
        const bevel = 0.008;
        const left = xa + joint / 2;
        const right = xb - joint / 2;
        const near = za + joint / 2;
        const far = zb - joint / 2;
        if (right - left <= bevel * 2 || far - near <= bevel * 2) return;
        const uvAt = (x: number, z: number): [number, number] => [
          u0 + ((x - x0) / (x1 - x0)) * (u1 - u0),
          v0 + ((z - z0) / (z1 - z0)) * (v1 - v0),
        ];
        const outer = [
          [left, near],
          [right, near],
          [right, far],
          [left, far],
        ] as const;
        const inner = [
          [left + bevel, near + bevel],
          [right - bevel, near + bevel],
          [right - bevel, far - bevel],
          [left + bevel, far - bevel],
        ] as const;
        const addVertex = (x: number, y: number, z: number, darken = 1) => {
          batch.positions.push(x, y, z);
          batch.colors.push(
            (stoneTone + stoneWarmth) * darken,
            stoneTone * darken,
            (stoneTone - stoneWarmth) * darken,
            1,
          );
          batch.uvs.push(...uvAt(x, z));
          return batch.positions.length / 3 - 1;
        };
        const lower = outer.map(([x, z]) => addVertex(x, 0.001, z, 0.76));
        const upper = inner.map(([x, z]) => addVertex(x, 0.008, z));
        const addQuad = (a: number, b: number, c: number, d: number) => {
          batch.indices.push(a, b, c, b, d, c);
        };
        // Textured slab face, four perimeter bevels, and darkened joint walls.
        batch.indices.push(upper[0]!, upper[1]!, upper[3]!, upper[1]!, upper[2]!, upper[3]!);
        for (let edge = 0; edge < 4; edge++) {
          const next = (edge + 1) % 4;
          addQuad(lower[edge]!, lower[next]!, upper[edge]!, upper[next]!);
        }
      };
      const cutX0 = drainX - drainHalfWidth;
      const cutX1 = drainX + drainHalfWidth;
      const cutZ0 = Math.max(z0, drainStart);
      const cutZ1 = Math.min(z1, drainOpeningEnd);
      if (col === 0 && cutZ1 > cutZ0) {
        // The west drain is a real gap in the terrazzo surface. Preserve
        // the same atlas tile across each clipped piece around the channel.
        appendTile(x0, cutX0, z0, z1);
        appendTile(cutX1, x1, z0, z1);
        appendTile(cutX0, cutX1, z0, cutZ0);
        appendTile(cutX0, cutX1, cutZ1, z1);
      } else {
        appendTile(x0, x1, z0, z1);
      }
    }
  }
  floorBatches.forEach((batch, i) => {
    const floor = new Mesh(i === 0 ? "floor" : `floor.section.${i}`, scene);
    const normals: number[] = [];
    VertexData.ComputeNormals(batch.positions, batch.indices, normals);
    const data = new VertexData();
    data.positions = batch.positions;
    data.indices = batch.indices;
    data.normals = normals;
    data.uvs = batch.uvs;
    data.colors = batch.colors;
    data.applyToMesh(floor, false);
    floor.material = mats.terrazzoHall;
    floor.useVertexColors = true;
    floor.parent = root;
    if (i === 0) registry.register("floor", floor);
  });
  // One corridor-scale wear map keeps the traffic marks coherent along the
  // walking lanes. Repeating the same small alpha texture across dozens of
  // independently sized patches made the scuffs visibly stamp-like.
  const scuffRng = new RngStream("loop.dressing", runSeed, "floor-traffic-wear");
  const scuffWidth = 512;
  const scuffHeight = 2048;
  const scuffTexture = new DynamicTexture(
    "tex.floor.trafficWear",
    { width: scuffWidth, height: scuffHeight },
    scene,
    true,
  );
  scuffTexture.hasAlpha = true;
  const scuffCtx = scuffTexture.getContext() as unknown as CanvasRenderingContext2D;
  scuffCtx.clearRect(0, 0, scuffWidth, scuffHeight);
  const scuffX = (meters: number): number => ((meters + floorWidth / 2) / floorWidth) * scuffWidth;
  const scuffZ = (meters: number): number => (meters / len) * scuffHeight;
  for (let i = 0; i < 250; i++) {
    const laneX = scuffRng.pick([-0.55, 1.35]);
    const centerX = scuffX(laneX + scuffRng.range(-0.24, 0.24));
    const centerZ = scuffZ(scuffRng.range(C.z0 + 2, C.z1 - 2));
    const halfWidth = (scuffRng.range(0.004, 0.022) / floorWidth) * scuffWidth;
    const halfLength = (scuffRng.range(0.07, 0.32) / len) * scuffHeight;
    const gray = scuffRng.int(55, 93);
    const alpha = scuffRng.range(0.11, 0.24);
    scuffCtx.fillStyle = `rgba(${gray + 3},${gray + 1},${gray},${alpha})`;
    scuffCtx.beginPath();
    scuffCtx.ellipse(centerX, centerZ, halfWidth, halfLength, scuffRng.range(-0.18, 0.18), 0, Math.PI * 2);
    scuffCtx.fill();
  }
  // Wheel and shoe rubber transfer forms thin travel-aligned streaks, with
  // only occasional broader mop haze between the two common traffic paths.
  for (let i = 0; i < 64; i++) {
    const laneX = scuffRng.pick([-0.55, 1.35]);
    const x = scuffX(laneX + scuffRng.range(-0.2, 0.2));
    const z = scuffZ(scuffRng.range(C.z0 + 1.5, C.z1 - 1.5));
    const length = (scuffRng.range(0.22, 1.1) / len) * scuffHeight;
    scuffCtx.strokeStyle = `rgba(76,73,68,${scuffRng.range(0.08, 0.16)})`;
    scuffCtx.lineWidth = (scuffRng.range(0.003, 0.012) / floorWidth) * scuffWidth;
    scuffCtx.lineCap = "round";
    scuffCtx.beginPath();
    scuffCtx.moveTo(x + scuffRng.range(-1.5, 1.5), z - length / 2);
    scuffCtx.lineTo(x + scuffRng.range(-1.5, 1.5), z + length / 2);
    scuffCtx.stroke();
  }
  for (let i = 0; i < 52; i++) {
    const laneX = scuffRng.pick([-0.55, 1.35]);
    const x = scuffX(laneX + scuffRng.range(-0.28, 0.28));
    const y = scuffZ(scuffRng.range(C.z0 + 1.5, C.z1 - 1.5));
    const rx = (scuffRng.range(0.035, 0.14) / floorWidth) * scuffWidth;
    const ry = (scuffRng.range(0.04, 0.18) / len) * scuffHeight;
    const gray = scuffRng.int(67, 103);
    const stain = scuffCtx.createRadialGradient(x, y, 0, x, y, rx);
    stain.addColorStop(0, `rgba(${gray + 4},${gray + 2},${gray},0.22)`);
    stain.addColorStop(0.62, `rgba(${gray},${gray - 2},${gray - 4},0.1)`);
    stain.addColorStop(1, `rgba(${gray},${gray - 2},${gray - 4},0)`);
    scuffCtx.fillStyle = stain;
    scuffCtx.beginPath();
    scuffCtx.ellipse(x, y, rx, ry, scuffRng.range(-0.2, 0.2), 0, Math.PI * 2);
    scuffCtx.fill();
  }
  scuffTexture.update();
  const scuffMaterial = new StandardMaterial("mat.floor.trafficWear", scene);
  scuffMaterial.diffuseTexture = scuffTexture;
  scuffMaterial.useAlphaFromDiffuseTexture = true;
  scuffMaterial.diffuseColor = new Color3(0.78, 0.76, 0.72);
  scuffMaterial.specularColor = Color3.Black();
  // Floor wear shares the stone's lighting instead of sitting on top as an
  // unlit decal; grazing fixture pools should reveal it only where light
  // actually reaches the walking lanes.
  scuffMaterial.disableLighting = false;
  scuffMaterial.alpha = 0.76;
  scuffMaterial.backFaceCulling = false;
  scuffMaterial.zOffset = -2;
  const scuffPositions = [
    -floorWidth / 2,
    0.006,
    C.z0,
    floorWidth / 2,
    0.006,
    C.z0,
    -floorWidth / 2,
    0.006,
    C.z1,
    floorWidth / 2,
    0.006,
    C.z1,
  ];
  const scuffUvs = [0, 0, 1, 0, 0, 1, 1, 1];
  const scuffIndices = [0, 1, 2, 1, 3, 2];
  const scuffMesh = new Mesh("dress.floor.trafficWear", scene);
  const scuffNormals: number[] = [];
  VertexData.ComputeNormals(scuffPositions, scuffIndices, scuffNormals);
  const scuffData = new VertexData();
  scuffData.positions = scuffPositions;
  scuffData.indices = scuffIndices;
  scuffData.normals = scuffNormals;
  scuffData.uvs = scuffUvs;
  scuffData.applyToMesh(scuffMesh, false);
  scuffMesh.material = scuffMaterial;
  scuffMesh.parent = root;
  colliders.push(kit.collider("floorCol", floorWidth, 0.1, len, new Vector3(0, -0.05, zc), scene, root));

  // Put the structural slab above the suspended tile grid. The 300 mm
  // service plenum conceals the cable trays while leaving the lower duct and
  // sprinkler main visible as the services that need floor access.
  const plenumDepth = 0.3;
  const ceil = kit.box("ceiling", C.xHalf * 2 + 0.3, 0.1, len, mats.concrete, scene, root);
  ceil.position = new Vector3(0, C.height + plenumDepth + 0.05, zc);
  colliders.push(
    kit.collider("ceilCol", C.xHalf * 2 + 0.3, 0.1, len, new Vector3(0, C.height + 0.05, zc), scene, root),
  );
  for (const side of [-1, 1] as const) {
    const returnWall = kit.box(
      `dress.plenum.return.${side}`,
      0.12,
      plenumDepth,
      len,
      mats.concrete,
      scene,
      root,
    );
    returnWall.position = new Vector3(side * C.xHalf, C.height + plenumDepth / 2, zc);
  }

  // Exposed T-grid for 600 mm mineral-fibre panels. Six stock-length main
  // tees run the corridor; 600 mm cross tees stop at their
  // webs and perimeter angles instead of forming an impossible continuous
  // lattice. The flange faces down, with the narrow tee web buried in the
  // ceiling plenum.
  const ceilingModule = 0.6;
  const gridFlangeY = C.height - 0.013;
  const gridWebY = C.height + 0.003;
  const mainTees = [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5];
  const runnerParts: kit.BoxPart[] = [];
  const runnerStock = 3.6;
  const runnerJoint = 0.035;
  for (const x of mainTees) {
    for (let z0 = C.z0; z0 < C.z1; z0 += runnerStock + runnerJoint) {
      const stockLength = Math.min(runnerStock, C.z1 - z0);
      const localZ = z0 + stockLength / 2;
      runnerParts.push(
        { x, y: gridWebY, z: localZ, w: 0.006, h: 0.032, d: stockLength },
        { x, y: gridFlangeY, z: localZ, w: 0.024, h: 0.006, d: stockLength },
      );
      if (z0 + stockLength < C.z1) {
        for (const spliceSide of [-1, 1]) {
          runnerParts.push({
            x: x + spliceSide * 0.006,
            y: gridWebY,
            z: z0 + stockLength + runnerJoint / 2,
            w: 0.005,
            h: 0.02,
            d: 0.14,
          });
        }
      }
    }
  }
  kit.boxBatch("dress.ceil.mainT", runnerParts, mats.steel, scene, root);

  const crossTeeParts: kit.BoxPart[] = [];
  const panelEdges = [-C.xHalf + 0.05, ...mainTees, C.xHalf - 0.05];
  const panelBays: [number, number][] = panelEdges.slice(0, -1).map((x, i) => [x, panelEdges[i + 1]!]);
  // Give each physical mineral-fibre tile its own atlas cell and mild
  // age tint. The slab remains as the plenum backing; these thin, batched
  // underside faces follow the 600 mm T-grid and keep a shallow reveal at
  // every panel edge.
  const ceilingPanelPositions: number[] = [];
  const ceilingPanelUvs: number[] = [];
  const ceilingPanelColors: number[] = [];
  const ceilingPanelIndices: number[] = [];
  const ceilingPanelLayout = new RngStream("loop.dressing", runSeed, "ceiling-panel-layout");
  const ceilingPanelTone = new RngStream("loop.dressing", runSeed, "ceiling-panel-tone");
  const ceilingTileInset = 1.5 / 1254;
  const ceilingUSpan = 1.5;
  const ceilingVSpan = 22.9167;
  const panelReveal = 0.004;
  type CeilingPanelRect = { x0: number; x1: number; z0: number; z1: number };
  const trofferCutouts: CeilingPanelRect[] = [];
  for (const [zoneStart, zoneEnd] of [
    [0, 14],
    [14, 32],
    [32, 46],
    [46, 55],
  ] as const) {
    for (let lightZ = zoneStart + 2.5; lightZ < zoneEnd; lightZ += 4) {
      for (const lightX of trofferRows) {
        trofferCutouts.push({
          x0: lightX - 0.6,
          x1: lightX + 0.6,
          z0: lightZ - 0.3,
          z1: lightZ + 0.3,
        });
      }
    }
  }
  const subtractTroffer = (panel: CeilingPanelRect, cutout: CeilingPanelRect): CeilingPanelRect[] => {
    const x0 = Math.max(panel.x0, cutout.x0);
    const x1 = Math.min(panel.x1, cutout.x1);
    const z0 = Math.max(panel.z0, cutout.z0);
    const z1 = Math.min(panel.z1, cutout.z1);
    if (x0 >= x1 || z0 >= z1) return [panel];
    const pieces: CeilingPanelRect[] = [];
    if (panel.z0 < z0) pieces.push({ x0: panel.x0, x1: panel.x1, z0: panel.z0, z1: z0 });
    if (z1 < panel.z1) pieces.push({ x0: panel.x0, x1: panel.x1, z0: z1, z1: panel.z1 });
    if (panel.x0 < x0) pieces.push({ x0: panel.x0, x1: x0, z0, z1 });
    if (x1 < panel.x1) pieces.push({ x0: x1, x1: panel.x1, z0, z1 });
    return pieces;
  };
  for (let z0 = C.z0; z0 < C.z1; z0 += ceilingModule) {
    const z1 = Math.min(C.z1, z0 + ceilingModule);
    for (const [x0, x1] of panelBays) {
      const tile = ceilingPanelLayout.int(0, 16);
      const atlasU = tile % 4;
      const atlasV = Math.floor(tile / 4);
      const flipU = ceilingPanelLayout.int(0, 2) === 1;
      const flipV = ceilingPanelLayout.int(0, 2) === 1;
      const cellU0 = atlasU / 4 + ceilingTileInset;
      const cellU1 = (atlasU + 1) / 4 - ceilingTileInset;
      const cellV0 = atlasV / 4 + ceilingTileInset;
      const cellV1 = (atlasV + 1) / 4 - ceilingTileInset;
      const u0 = (flipU ? cellU1 : cellU0) / ceilingUSpan;
      const u1 = (flipU ? cellU0 : cellU1) / ceilingUSpan;
      const v0 = (flipV ? cellV1 : cellV0) / ceilingVSpan;
      const v1 = (flipV ? cellV0 : cellV1) / ceilingVSpan;
      const px0 = x0 + panelReveal;
      const px1 = x1 - panelReveal;
      const pz0 = z0 + panelReveal;
      const pz1 = z1 - panelReveal;
      const tone = ceilingPanelTone.range(0.94, 1.025);
      // One acoustic tile is missing here. Keep the opening clear so its
      // plenum, junction box, and cable drop read as one serviceable assembly.
      if (Math.abs((x0 + x1) / 2 + 1.2) < 0.001 && Math.abs(z0 - 22.2) < 0.001) continue;
      let panelPieces: CeilingPanelRect[] = [{ x0: px0, x1: px1, z0: pz0, z1: pz1 }];
      for (const cutout of trofferCutouts) {
        panelPieces = panelPieces.flatMap((piece) => subtractTroffer(piece, cutout));
      }
      for (const piece of panelPieces) {
        const base = ceilingPanelPositions.length / 3;
        const y = C.height - 0.01;
        ceilingPanelPositions.push(
          piece.x0,
          y,
          piece.z0,
          piece.x0,
          y,
          piece.z1,
          piece.x1,
          y,
          piece.z0,
          piece.x1,
          y,
          piece.z1,
        );
        const uAt = (x: number) => u0 + ((x - px0) / (px1 - px0)) * (u1 - u0);
        const vAt = (z: number) => v0 + ((z - pz0) / (pz1 - pz0)) * (v1 - v0);
        ceilingPanelUvs.push(
          uAt(piece.x0),
          vAt(piece.z0),
          uAt(piece.x0),
          vAt(piece.z1),
          uAt(piece.x1),
          vAt(piece.z0),
          uAt(piece.x1),
          vAt(piece.z1),
        );
        for (let vertex = 0; vertex < 4; vertex++) {
          ceilingPanelColors.push(tone, tone, tone, 1);
        }
        // Babylon's normal computation uses left-handed winding here, so this
        // order gives the underside a downward-facing normal for the corridor.
        ceilingPanelIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
    }
  }
  const ceilingPanelNormals: number[] = [];
  VertexData.ComputeNormals(ceilingPanelPositions, ceilingPanelIndices, ceilingPanelNormals);
  const ceilingPanels = new Mesh("ceiling.panels", scene);
  const ceilingPanelData = new VertexData();
  ceilingPanelData.positions = ceilingPanelPositions;
  ceilingPanelData.indices = ceilingPanelIndices;
  ceilingPanelData.normals = ceilingPanelNormals;
  ceilingPanelData.uvs = ceilingPanelUvs;
  ceilingPanelData.colors = ceilingPanelColors;
  ceilingPanelData.applyToMesh(ceilingPanels, false);
  ceilingPanels.material = mats.ceiling;
  ceilingPanels.useVertexColors = true;
  ceilingPanels.parent = root;
  for (let z = ceilingModule; z < C.z1; z += ceilingModule) {
    for (const [x0, x1] of panelBays) {
      const teeLength = x1 - x0 - 0.016;
      const x = (x0 + x1) / 2;
      // Only the flange is visible under intact acoustic panels. Keep the
      // hardware where the open service bay exposes the plenum.
      crossTeeParts.push({ x, y: gridFlangeY, z, w: teeLength, h: 0.006, d: 0.024, omitFaces: ["+y"] });
      if (Math.abs(z - 22.5) <= 1.2 && x < -0.3) {
        crossTeeParts.push(
          { x, y: gridWebY, z, w: teeLength, h: 0.032, d: 0.006 },
          { x: x0, y: gridWebY, z, w: 0.018, h: 0.022, d: 0.018 },
          { x: x1, y: gridWebY, z, w: 0.018, h: 0.022, d: 0.018 },
        );
      }
    }
  }
  kit.boxBatchesAlongZ("dress.ceil.crossT", crossTeeParts, mats.steel, scene, root);
  // Hanger wires tie the main tees back to the slab. The central duct's
  // trapeze carries both adjacent runners across the service spine.
  const ceilingHangerParts: kit.BoxPart[] = [];
  const ceilingHangerFinish = new PBRMaterial("mat.ceil.suspension", scene);
  ceilingHangerFinish.albedoColor = new Color3(0.42, 0.44, 0.44);
  ceilingHangerFinish.metallic = 0.72;
  ceilingHangerFinish.roughness = 0.48;
  ceilingHangerFinish.environmentIntensity = 0.65;
  for (const x of mainTees) {
    // Keep individual hanger rods clear of the duct shell. At this section,
    // the trapeze rail spans the two adjacent runners instead.
    if (Math.abs(x - ductX) <= ductWidth / 2 + 0.05) continue;
    for (let z = 0.6; z < C.z1; z += 1.2) {
      ceilingHangerParts.push(
        {
          x,
          y: C.height + 0.15,
          z,
          w: 0.003,
          h: plenumDepth - 0.008,
          d: 0.003,
        },
        {
          // Formed anchors bear against the structural slab and the T-grid web.
          x,
          y: C.height + plenumDepth - 0.003,
          z,
          w: 0.03,
          h: 0.006,
          d: 0.03,
        },
        {
          x,
          y: gridWebY,
          z,
          w: 0.018,
          h: 0.014,
          d: 0.018,
        },
      );
    }
  }
  const ceilingHangers = kit.boxBatch(
    "dress.ceil.hangers",
    ceilingHangerParts,
    ceilingHangerFinish,
    scene,
    root,
  );
  ceilingHangers.isPickable = false;
  // Galvanized perimeter angle closes the ceiling T-grid against the wall.
  // Short stock lengths and their expansion gaps keep the edge from reading
  // as one impossible 55 m strip of fabricated metal.
  const edgeStock = 5.4;
  const edgeGap = 0.035;
  for (const side of [-1, 1] as const) {
    for (let z0 = C.z0; z0 < C.z1; z0 += edgeStock + edgeGap) {
      const z1 = Math.min(C.z1, z0 + edgeStock);
      const stockLength = z1 - z0;
      const stockCenter = (z0 + z1) / 2;
      const horizontal = kit.box(
        `dress.ceilperim.h.${side}.${z0.toFixed(2)}`,
        0.1,
        0.025,
        stockLength,
        mats.steel,
        scene,
        root,
      );
      horizontal.position = new Vector3(side * (C.xHalf - 0.05), C.height - 0.014, stockCenter);
      const vertical = kit.box(
        `dress.ceilperim.v.${side}.${z0.toFixed(2)}`,
        0.02,
        0.055,
        stockLength,
        mats.steel,
        scene,
        root,
      );
      vertical.position = new Vector3(side * (C.xHalf - 0.07), C.height - 0.043, stockCenter);
    }
  }

  // Dropped bulkheads mark the gallery and clinic transitions. Recessed
  // slots at both wall-side edges let the cable trays and their adjacent
  // conduits pass through without intersecting a solid beam.
  for (const [nm, z] of [
    ["clinic", 32],
    ["gallery", 14],
  ] as const) {
    // The dropped soffit is a real beam, but the central HVAC trunk runs
    // below the ceiling plane here. Leave a framed service opening instead
    // of letting the beam pass through the duct shell.
    const soffitHalfWidth = 1.4;
    const ductOpeningHalfWidth = ductWidth / 2 + 0.045;
    const soffitWingWidth = soffitHalfWidth - ductOpeningHalfWidth;
    const ductTop = ductY + ductHeight / 2;
    const openingTrimHeight = 0.035;
    const openingTrimBottom = ductTop + 0.025;
    const openingTrimCenterY = openingTrimBottom + openingTrimHeight / 2 - (C.height - 0.15);
    const soffitParts: kit.BoxPart[] = [
      {
        x: -(ductOpeningHalfWidth + soffitWingWidth / 2),
        y: 0,
        z: 0,
        w: soffitWingWidth,
        h: 0.3,
        d: 0.6,
      },
      {
        x: ductOpeningHalfWidth + soffitWingWidth / 2,
        y: 0,
        z: 0,
        w: soffitWingWidth,
        h: 0.3,
        d: 0.6,
      },
      // A shallow painted collar returns around the duct penetration with
      // 25 mm clearance to the folded metal skin.
      {
        x: 0,
        y: openingTrimCenterY,
        z: 0,
        w: ductOpeningHalfWidth * 2 + 0.03,
        h: openingTrimHeight,
        d: 0.6,
      },
      { x: -1.755, y: 0, z: 0, w: 0.09, h: 0.3, d: 0.6 },
      { x: 1.755, y: 0, z: 0, w: 0.09, h: 0.3, d: 0.6 },
      { x: -1.555, y: -0.09, z: 0, w: 0.31, h: 0.12, d: 0.6 },
      { x: 1.555, y: -0.09, z: 0, w: 0.31, h: 0.12, d: 0.6 },
      // A shallow painted return caps the bulkhead below the service slots.
      { x: 0, y: -0.175, z: 0, w: C.xHalf * 2, h: 0.05, d: 0.66 },
    ];
    const soffit = kit.boxBatch(`dress.soffit.${nm}`, soffitParts, mats.wallPanel, scene, root);
    soffit.position = new Vector3(0, C.height - 0.15, z);
  }

  // Skirting + wall caps — left wall has feature bands, right wall carries
  // the gallery glass z 20–32.
  const wallRuns = new Map<string, AbstractMesh>();
  const wallTileLayout = new RngStream("loop.dressing", runSeed, "wall-tile-layout");
  const wallTileFiring = new RngStream("loop.dressing", runSeed, "wall-tile-firing");
  const wallTileOrientation = new RngStream("loop.dressing", runSeed, "wall-tile-orientation");
  const wallPlasterPhase = new RngStream("loop.dressing", runSeed, "wall-plaster-phase");
  const wallPlasterTone = new RngStream("loop.dressing", runSeed, "wall-plaster-tone");
  const wallWearLayout = new RngStream("loop.dressing", runSeed, "wall-wear-layout");
  const addWallRun = (
    name: string,
    side: -1 | 1,
    start: number,
    end: number,
    material: Material = mats.wallPanel,
  ): AbstractMesh => {
    // Keep the plaster field continuous over one uninterrupted wall run.
    // Per-panel UV offsets made every 2.4 m section look like a separate
    // printed board instead of one painted wall.
    const plasterUPhase = wallPlasterPhase.draw();
    const plasterVPhase = wallPlasterPhase.draw();
    const wall = kit.wallRun(name, side * C.xHalf, start, end, C.height, material, scene, root, registry);
    // Two columns by four rows in the atlas encode 600 × 300 mm tiles.
    // Scale this mesh's UVs by run length so the shell keeps that module
    // size while shared material texture transforms stay tuned for props.
    const uvs = wall.getVerticesData(VertexBuffer.UVKind);
    if (uvs) {
      const uScale = (end - start) / (1.2 * 8);
      const vScale = C.height / (1.2 * 2);
      for (let i = 0; i < uvs.length; i += 2) {
        uvs[i] = uvs[i]! * uScale;
        uvs[i + 1] = uvs[i + 1]! * vScale;
      }
      wall.setVerticesData(VertexBuffer.UVKind, uvs, false);
    }
    wallRuns.set(name, wall);
    const tileMaterial =
      material === clinicWall
        ? clinicWallCourse
        : material === serviceWall
          ? serviceWallCourse
          : mats.wallCourse;
    const tilePositions: number[] = [];
    const tileColors: number[] = [];
    const tileUvs: number[] = [];
    const tileIndices: number[] = [];
    // The atlas includes a mortar border around each tile. Crop it from the
    // face texture because the gaps below are modeled at real scale.
    const tileInsetU = 6 / 1774;
    const tileInsetV = 6 / 887;
    const tileJoint = 0.0035;
    const tileBevel = 0.012;
    const tileFaceDepth = 0.0045;
    const wainscotHeight = 1.2;
    for (let row = 0; row < Math.ceil(wainscotHeight / 0.3); row++) {
      const y0 = row * 0.3;
      const y1 = Math.min(C.height, y0 + 0.3);
      const stagger = row % 2 === 0 ? 0 : 0.3;
      for (let column = Math.floor((start - stagger) / 0.6); ; column++) {
        const tileStart = column * 0.6 + stagger;
        if (tileStart >= end) break;
        const clipStart = Math.max(start, tileStart);
        const clipEnd = Math.min(end, tileStart + 0.6);
        if (clipEnd <= clipStart) continue;
        const tile = wallTileLayout.int(0, 16);
        const flipU = wallTileOrientation.int(0, 2) === 1;
        const flipV = wallTileOrientation.int(0, 2) === 1;
        // Glazed tiles show mild kiln and cleaning variation across a long
        // station wall. Give each physical tile a stable, low-contrast
        // warm/cool shift; the atlas keeps its chips and grout detail.
        const firingTone = wallTileFiring.range(0.92, 1.04);
        const firingWarmth = wallTileFiring.range(-0.014, 0.014);
        const atlasU = tile % 4;
        const atlasV = Math.floor(tile / 4);
        const cellU0 = atlasU / 4 + tileInsetU;
        const cellU1 = (atlasU + 1) / 4 - tileInsetU;
        const u0 = cellU0 + ((clipStart - tileStart) / 0.6) * (cellU1 - cellU0);
        const u1 = cellU0 + ((clipEnd - tileStart) / 0.6) * (cellU1 - cellU0);
        const v0 = atlasV / 4 + tileInsetV;
        const v1 = (atlasV + 1) / 4 - tileInsetV;
        const x = side * (C.xHalf - 0.062);
        const base = tilePositions.length / 3;
        // Pull each ceramic face back from its module edge. A shallow
        // perimeter bevel rises from the recessed grout bed to the glazed
        // face, so raking corridor light catches individual tile edges.
        const grid = 3;
        const jointAtStart = Math.abs(clipStart - tileStart) < 1e-5;
        const jointAtEnd = Math.abs(clipEnd - (tileStart + 0.6)) < 1e-5;
        const insetStart = jointAtStart ? tileJoint : 0;
        const insetEnd = jointAtEnd ? tileJoint : 0;
        const faceStart = clipStart + insetStart;
        const faceEnd = clipEnd - insetEnd;
        const faceY0 = y0 + tileJoint;
        const faceY1 = y1 - tileJoint;
        const faceWidth = faceEnd - faceStart;
        const faceHeight = faceY1 - faceY0;
        const uBevel = Math.min(tileBevel, faceWidth * 0.45) / faceWidth;
        const vBevel = Math.min(tileBevel, faceHeight * 0.45) / faceHeight;
        const uSteps = [0, uBevel, 1 - uBevel, 1];
        const vSteps = [0, vBevel, 1 - vBevel, 1];
        const smooth = (value: number): number => {
          const t = Math.max(0, Math.min(1, value));
          return t * t * (3 - 2 * t);
        };
        for (let gy = 0; gy <= grid; gy++) {
          const v = vSteps[gy]!;
          const y = faceY0 + (faceY1 - faceY0) * v;
          for (let gx = 0; gx <= grid; gx++) {
            const u = uSteps[gx]!;
            const z = faceStart + (faceEnd - faceStart) * u;
            const edgeDistance = Math.min(
              u * (faceEnd - faceStart),
              (1 - u) * (faceEnd - faceStart),
              v * (faceY1 - faceY0),
              (1 - v) * (faceY1 - faceY0),
            );
            const bevel = smooth(edgeDistance / tileBevel);
            const surfaceDepth = 0.0007 + tileFaceDepth * bevel;
            const glazeCloud = wallTileFiring.range(0.978, 1.022);
            const localWarmth = wallTileFiring.range(-0.004, 0.004);
            const floorSoil = row === 0 ? 1 - 0.035 * (1 - v) : 1;
            const edgeShade = 0.94 + 0.06 * bevel;
            const tone = firingTone * glazeCloud * floorSoil * edgeShade;
            // The wall shell sits behind this face; offset toward the room
            // on both sides so the modeled edge and recessed joint remain
            // visible instead of being occluded by the wall run.
            tilePositions.push(x - side * surfaceDepth, y, z);
            tileColors.push(tone + firingWarmth + localWarmth, tone, tone - firingWarmth - localWarmth, 1);
            tileUvs.push(
              flipU ? u1 - (u1 - u0) * u : u0 + (u1 - u0) * u,
              flipV ? v1 - (v1 - v0) * v : v0 + (v1 - v0) * v,
            );
          }
        }
        for (let gy = 0; gy < grid; gy++) {
          for (let gx = 0; gx < grid; gx++) {
            const a = base + gy * (grid + 1) + gx;
            const b = a + 1;
            const c = a + grid + 1;
            const d = c + 1;
            if (side < 0) tileIndices.push(a, b, c, b, d, c);
            else tileIndices.push(a, c, b, b, c, d);
          }
        }
      }
    }
    const tileNormals: number[] = [];
    VertexData.ComputeNormals(tilePositions, tileIndices, tileNormals);
    const courses = new Mesh(`wall.course.${name}`, scene);
    const courseData = new VertexData();
    courseData.positions = tilePositions;
    courseData.indices = tileIndices;
    courseData.normals = tileNormals;
    courseData.colors = tileColors;
    courseData.uvs = tileUvs;
    courseData.applyToMesh(courses, false);
    courses.material = tileMaterial;
    courses.useVertexColors = true;
    courses.parent = root;
    // Tile is limited to the impact and splash zone. Above it, painted
    // concrete repeats on a 2.4 m panel module and catches the corridor light
    // with a broader, less glossy response than the glazed ceramic.
    for (let panelStart = start, panel = 0; panelStart < end; panelStart += 2.4, panel++) {
      const panelEnd = Math.min(end, panelStart + 2.4);
      const plaster = kit.plane(
        `wall.plaster.${name}.${panel}`,
        panelEnd - panelStart,
        C.height - wainscotHeight,
        wallPlaster,
        scene,
        root,
      );
      // Keep paint renewal subtle and uncommon. The plaster texture carries
      // the surface grain; large per-panel color jumps falsely outlined each
      // 2.4 m repeat as a separate sheet.
      const repaired = wallPlasterTone.chance(0.06);
      const paintTone = repaired ? wallPlasterTone.range(0.975, 0.99) : wallPlasterTone.range(0.994, 1.006);
      const paintWarmth = repaired
        ? wallPlasterTone.range(-0.004, -0.001)
        : wallPlasterTone.range(-0.002, 0.002);
      const paintColor = [paintTone + paintWarmth, paintTone, paintTone - paintWarmth, 1];
      plaster.setVerticesData(
        VertexBuffer.ColorKind,
        new Float32Array([...paintColor, ...paintColor, ...paintColor, ...paintColor]),
        false,
      );
      plaster.useVertexColors = true;
      // CreatePlane's front normal is -Z; rotate that face toward the corridor.
      plaster.rotation.y = side * (Math.PI / 2);
      plaster.position = new Vector3(
        side * (C.xHalf - 0.062),
        wainscotHeight + (C.height - wainscotHeight) / 2,
        (panelStart + panelEnd) / 2,
      );
      const plasterUvs = plaster.getVerticesData(VertexBuffer.UVKind);
      if (plasterUvs) {
        const uScale = (panelEnd - panelStart) / 2.4;
        const vScale = (C.height - wainscotHeight) / 2.4;
        // Track the physical z coordinate from the start of this continuous
        // wall run; the source texture tiles without a visible reset at each
        // 2.4 m geometry section.
        const uOffset = plasterUPhase + (panelStart - start) / 2.4;
        const vOffset = plasterVPhase;
        for (let i = 0; i < plasterUvs.length; i += 2) {
          plasterUvs[i] = plasterUvs[i]! * uScale + uOffset;
          plasterUvs[i + 1] = plasterUvs[i + 1]! * vScale + vOffset;
        }
        plaster.setVerticesData(VertexBuffer.UVKind, plasterUvs, false);
      }
    }
    const plasterJointParts: kit.BoxPart[] = [];
    // Plastered masonry needs movement joints at structural intervals, not
    // dark reveals at every texture repeat. Keep the joints sparse and flush.
    for (let z = start + 7.2; z < end - 0.08; z += 7.2) {
      plasterJointParts.push({
        x: side * (C.xHalf - 0.065),
        y: wainscotHeight + (C.height - wainscotHeight) / 2,
        z,
        w: 0.004,
        h: C.height - wainscotHeight - 0.08,
        d: 0.006,
      });
    }
    if (plasterJointParts.length) {
      const plasterJoints = kit.boxBatch(
        `wall.plaster.joints.${name}`,
        plasterJointParts,
        mats.rubber,
        scene,
        root,
      );
      plasterJoints.isPickable = false;
    }
    const tileCapParts: kit.BoxPart[] = [];
    for (let capStart = start; capStart < end; capStart += 1.2) {
      const capEnd = Math.min(end, capStart + 1.2);
      tileCapParts.push({
        x: side * (C.xHalf - 0.07),
        y: wainscotHeight,
        z: (capStart + capEnd) / 2,
        w: 0.024,
        h: 0.028,
        d: capEnd - capStart - (capEnd < end ? 0.006 : 0),
      });
    }
    const tileCap = kit.boxBatch(`wall.wainscot.cap.${name}`, tileCapParts, mats.steel, scene, root);
    tileCap.isPickable = false;
    // Soft accumulated dust and cleaning marks where tile meets the skirting.
    // Repeat per wall bay and sample the lower portion of the wear atlas so
    // the dirt gathers at floor level rather than stretching down the wall.
    const baseWear = kit.plane(`dress.wallwear.base.${name}`, end - start, 0.48, mats.wallWear, scene, root);
    baseWear.rotation.y = -side * (Math.PI / 2);
    baseWear.position = new Vector3(side * (C.xHalf - 0.065), 0.24, (start + end) / 2);
    const wearUvs = baseWear.getVerticesData(VertexBuffer.UVKind);
    if (wearUvs) {
      // Wear spans several tile modules before repeating. Offset each wall
      // run from a private seeded stream so adjacent bays never share the
      // same dirt streaks and no layout/anomaly RNG sequence is reseated.
      const repeats = (end - start) / 2.4;
      const offset = wallWearLayout.draw();
      for (let i = 0; i < wearUvs.length; i += 2) {
        wearUvs[i] = wearUvs[i]! * repeats + offset;
        wearUvs[i + 1] = 0.35 + wearUvs[i + 1]! * 0.65;
      }
      baseWear.setVerticesData(VertexBuffer.UVKind, wearUvs, false);
    }
    return wall;
  };
  addWallRun("wall.left.0", -1, 0, 12);
  // records wall face — split around the archives doorway (z 21.4–22.8)
  // so the glazed door recesses into a real room, not a plane on the bank
  addWallRun("wall.left.1a", -1, 12, 21.4);
  addWallRun("wall.left.1b", -1, 22.8, 32);
  {
    const aHead = kit.box("dress.archives.header", 0.12, C.height - 2.02, 1.46, mats.wallPanel, scene, root);
    aHead.position = new Vector3(-C.xHalf, 2.02 + (C.height - 2.02) / 2, 22.1);
    colliders.push(
      kit.collider("archives.headerCol", 0.14, C.height - 1.98, 1.5, aHead.position.clone(), scene, root),
    );
  }
  addWallRun("wall.left.2", -1, 32, 42, clinicWall);
  // wall.left.3 ends at the S-2 machinery bay mouth (z 46.2–49.4, a real
  // recess — see the bay block below); wall.left.4 resumes past it
  addWallRun("wall.left.3", -1, 42, 46.2, serviceWall);
  addWallRun("wall.left.4", -1, 49.4, 55, serviceWall);
  // wall.right.0 splits at the service doorway (z 15.0–16.0) — a real
  // opening behind the leaf so service.stairwell can reveal a throat
  addWallRun("wall.right.0", 1, 0, 15.0);
  // wall.right.0b splits again at the washroom doorway (z 18.2–19.2, a
  // real opening into the staff washroom built behind the wall below)
  addWallRun("wall.right.0b", 1, 16.0, 18.2);
  addWallRun("wall.right.0c", 1, 19.2, 20);
  const svcHeader = kit.box("service.door.header", 0.12, C.height - 2.2, 1.0, mats.wallPanel, scene, root);
  svcHeader.position = new Vector3(C.xHalf, 2.2 + (C.height - 2.2) / 2, 15.5);
  registry.register("service.door.header", svcHeader);

  // Stainless movement-joint covers at long structural intervals. The
  // continuous plaster and tiled wainscot should not be split by a full-height
  // metal strip at every texture repeat. Keep the covers out of openings.
  const revealRuns: { name: string; side: -1 | 1; start: number; end: number }[] = [
    { name: "wall.left.0", side: -1, start: 0, end: 12 },
    { name: "wall.left.1a", side: -1, start: 12, end: 21.4 },
    { name: "wall.left.1b", side: -1, start: 22.8, end: 32 },
    { name: "wall.left.2", side: -1, start: 32, end: 42 },
    { name: "wall.left.3", side: -1, start: 42, end: 46.2 },
    { name: "wall.left.4", side: -1, start: 49.4, end: 55 },
    { name: "wall.right.0", side: 1, start: 0, end: 15 },
    { name: "wall.right.0b", side: 1, start: 16, end: 18.2 },
    { name: "wall.right.0c", side: 1, start: 19.2, end: 20 },
    { name: "wall.right.2a", side: 1, start: 32, end: 33.8 },
    { name: "wall.right.2a2", side: 1, start: 36.2, end: 39.2 },
    { name: "wall.right.2b", side: 1, start: 40.6, end: 48.4 },
    { name: "wall.right.2.s", side: 1, start: 50.6, end: 55 },
  ];
  const buildWallJoints = (): void => {
    for (const { name, side, start, end } of revealRuns) {
      const wall = wallRuns.get(name);
      if (!wall) throw new Error(`missing wall run for panel joint: ${name}`);
      const gasketParts: kit.BoxPart[] = [];
      const steelParts: kit.BoxPart[] = [];
      for (let z = start + 7.2; z < end - 0.04; z += 7.2) {
        const localZ = z - wall.position.z;
        // A recessed elastomer joint and narrow cover sit on the inner face.
        gasketParts.push({ x: -side * 0.063, y: 0, z: localZ, w: 0.006, h: C.height - 0.12, d: 0.026 });
        steelParts.push({ x: -side * 0.064, y: 0, z: localZ, w: 0.008, h: C.height - 0.12, d: 0.01 });
        for (const y of [-(C.height / 2 - 0.16), C.height / 2 - 0.16]) {
          // Small flush heads at the ends of each cover strip show how the
          // wall assembly is actually fixed together at service height.
          steelParts.push({ x: -side * 0.062, y, z: localZ, w: 0.004, h: 0.014, d: 0.014 });
        }
      }
      kit.boxBatch(`walljoint.gasket.${name}`, gasketParts, mats.rubber, scene, wall);
      kit.boxBatch(`walljoint.steel.${name}`, steelParts, mats.steel, scene, wall);
    }
  };

  // Deep painted-concrete piers interrupt the corridor's long wall planes.
  // Their steel arrises, kick plates, and collision volumes make the frame
  // read as real structure at walking height, and keep players from passing
  // through the added geometry. Positions avoid doors, the glass room, and
  // large service props.
  const pierSpots: [side: -1 | 1, z: number][] = [
    [-1, 6],
    [1, 6],
    // The two dropped bulkheads mark real gallery and clinic structure;
    // continue each threshold down into both walls with full-height piers.
    [-1, 14],
    [1, 14],
    [-1, 32],
    [1, 32],
    [-1, 35],
    [1, 37],
    [-1, 42],
    [1, 44.5],
    [-1, 52],
    [1, 52.5],
  ];
  pierSpots.forEach(([side, z], i) => {
    // The east side has the red standpipe at x=1.85, so its pilasters are
    // narrower and leave a real clearance to the pipe; the west side uses a
    // broader 300 mm painted-concrete pier.
    const pierWidth = side < 0 ? 0.32 : 0.2;
    const pierLength = 0.54;
    const pierX = side * (C.xHalf - 0.09);
    const pier = kit.box(
      `dress.pilaster.structure.${i}`,
      pierWidth,
      C.height,
      pierLength,
      pierConcrete,
      scene,
      root,
    );
    pier.position = new Vector3(pierX, C.height / 2, z);
    for (const dz of [-1, 1]) {
      const arris = kit.box(
        `dress.pilaster.arris.${i}.${dz}`,
        0.012,
        C.height - 0.1,
        0.04,
        mats.steel,
        scene,
        root,
      );
      arris.position = new Vector3(
        pierX - side * (pierWidth / 2 + 0.006),
        C.height / 2,
        z + dz * (pierLength / 2 - 0.04),
      );
    }
    const kick = kit.box(
      `dress.pilaster.kick.${i}`,
      pierWidth + 0.01,
      0.14,
      pierLength,
      structureKick,
      scene,
      root,
    );
    kick.position = new Vector3(pierX, 0.07, z);
    colliders.push(
      kit.collider(
        `pilaster.col.${i}`,
        pierWidth + 0.02,
        C.height,
        pierLength + 0.02,
        new Vector3(pierX, C.height / 2, z),
        scene,
        root,
      ),
    );
  });

  // right wall 20–32: glass gallery — split around a glazed staff door
  // (z 27.5–28.7, in the gap between desk rows): two fixed panes + a
  // leaf, so the reading room can actually be entered when an anomaly
  // stands the door open
  const addGalleryGlassRun = (name: string, z0: number, z1: number): AbstractMesh => {
    const runMid = (z0 + z1) / 2;
    const panes: kit.BoxPart[] = [];
    const gaskets: kit.BoxPart[] = [];
    const settingBlocks: kit.BoxPart[] = [];
    const mullionAt = [z0];
    const bay = 1.2;
    const edgeGap = 0.01;
    for (let panelStart = z0; panelStart < z1; panelStart += bay) {
      const panelEnd = Math.min(z1, panelStart + bay);
      const panelMid = (panelStart + panelEnd) / 2;
      panes.push({
        x: 0,
        y: 0,
        z: panelMid - runMid,
        w: 0.012,
        h: 1.98,
        d: panelEnd - panelStart - edgeGap,
      });
      for (const edgeZ of [panelStart, panelEnd]) {
        gaskets.push({
          x: 0,
          y: 0,
          z: edgeZ - runMid,
          w: 0.018,
          h: 1.98,
          d: 0.008,
        });
      }
      for (const dz of [-0.42, 0.42]) {
        settingBlocks.push({
          x: 0,
          y: -0.98,
          z: panelMid - runMid + dz,
          w: 0.036,
          h: 0.024,
          d: 0.075,
        });
      }
      mullionAt.push(panelEnd);
    }
    const run = kit.boxBatch(name, panes, galleryGlass, scene, root);
    run.position = new Vector3(C.xHalf, 1.5, runMid);
    registry.register(name, run);
    const runId = name.endsWith(".b") ? "b" : "a";
    // A glazed screen needs a continuous shoe and head channel: the stock
    // panes sit between the raised base course and the steel header, rather
    // than appearing to float between isolated mullions. Keep these in the
    // static gallery family so the longer partition adds no draw calls.
    const channels = kit.boxBatch(
      `dress.gal.glazingChannel.${runId}`,
      [
        { x: 0, y: -0.96, z: 0, w: 0.075, h: 0.06, d: z1 - z0 },
        { x: 0, y: 0.96, z: 0, w: 0.075, h: 0.06, d: z1 - z0 },
      ],
      mats.steel,
      scene,
      root,
    );
    channels.position = new Vector3(C.xHalf, 1.5, runMid);
    const gasketMesh = kit.boxBatch(`dress.gal.glassGasket.${runId}`, gaskets, mats.rubber, scene, root);
    gasketMesh.position = new Vector3(C.xHalf, 1.5, runMid);
    const blockMesh = kit.boxBatch(
      `dress.gal.settingBlock.${runId}`,
      settingBlocks,
      mats.rubber,
      scene,
      root,
    );
    blockMesh.position = new Vector3(C.xHalf, 1.5, runMid);
    for (const mz of mullionAt) {
      if (Math.abs(mz - GDOOR_Z0) < 0.001 || Math.abs(mz - GDOOR_Z1) < 0.001) continue;
      const mullion = kit.box(`wall.gallery.mullion.${mz}`, 0.08, 2.08, 0.045, mats.steel, scene, root);
      mullion.position = new Vector3(C.xHalf, 1.5, mz);
    }
    return run;
  };
  // The gallery's observation glazing is clearer than the smoked door and
  // anomaly glass elsewhere. A slight neutral tint and broader reflection
  // soften bare point-light pinpricks while keeping the occupied room visible.
  const galleryGlass = mats.darkGlass.clone("mat.glass.gallery");
  galleryGlass.albedoColor = new Color3(0.16, 0.18, 0.19);
  galleryGlass.roughness = 0.14;
  galleryGlass.alpha = 0.4;
  galleryGlass.environmentIntensity = 0.95;
  const glass = addGalleryGlassRun("wall.gallery.glass", 20, GDOOR_Z0);
  addGalleryGlassRun("wall.gallery.glass.b", GDOOR_Z1, 32);
  const glassSmudgeMat = new StandardMaterial("mat.gallery.glass.smudge", scene);
  glassSmudgeMat.diffuseTexture = tex.darkGlassNote;
  glassSmudgeMat.useAlphaFromDiffuseTexture = true;
  glassSmudgeMat.diffuseColor = new Color3(0.7, 0.74, 0.76);
  // Oil and fingertip haze scatters corridor light; it should get quieter
  // in the shadowed glass bays rather than reading as a luminous overlay.
  // Handling haze should soften the pane, not create an extra round light
  // glint on top of the glass reflection itself.
  glassSmudgeMat.specularColor = new Color3(0.025, 0.027, 0.03);
  glassSmudgeMat.specularPower = 64;
  glassSmudgeMat.alpha = 0.8;
  glassSmudgeMat.disableLighting = false;
  glassSmudgeMat.disableDepthWrite = true;
  for (const [i, [z0, z1]] of (
    [
      [20, GDOOR_Z0],
      [GDOOR_Z1, 32],
    ] as const
  ).entries()) {
    // The fine contact film sits between glass and the corridor mullions,
    // so the framing stays crisp while handling marks catch grazing light.
    const smudge = kit.plane(`dress.gal.glassSmudge.${i}`, z1 - z0, 1.92, glassSmudgeMat, scene, root);
    smudge.position = new Vector3(C.xHalf - 0.035, 1.5, (z0 + z1) / 2);
    smudge.rotation.y = -Math.PI / 2;
  }
  for (const [lz0, lz1] of [
    [20, GDOOR_Z0],
    [GDOOR_Z1, 32],
  ] as const) {
    const glassLow = kit.box(`wall.gallery.low.${lz0}`, 0.12, 0.5, lz1 - lz0, mats.steel, scene, root);
    glassLow.position = new Vector3(C.xHalf, 0.25, (lz0 + lz1) / 2);
  }
  const glassHigh = kit.box("wall.gallery.high", 0.12, 0.5, 12, mats.steel, scene, root);
  glassHigh.position = new Vector3(C.xHalf, 2.75, 26);
  // door jambs at the hinge + strike lines
  for (const jz of [GDOOR_Z0, GDOOR_Z1]) {
    const jamb = kit.box(`wall.gallery.jamb.${jz}`, 0.09, 2.0, 0.1, mats.steel, scene, root);
    jamb.position = new Vector3(C.xHalf, 1.5, jz);
  }
  // the glazed leaf — closed it reads as another window bay; hinged on
  // the north jamb so it swings INTO the room when gallery.door opens it
  const leaf = new TransformNode("wall.gallery.door", scene);
  leaf.parent = root;
  leaf.position = new Vector3(C.xHalf, 1.5, GDOOR_Z0 + 0.06);
  registry.register("wall.gallery.door", leaf);
  for (const lz of [0.04, 1.04]) {
    const stile = kit.box(`wall.gallery.door.stile.${lz}`, 0.045, 2.0, 0.055, mats.steel, scene, leaf);
    stile.position = new Vector3(0, 0, lz);
  }
  for (const [ly, lh] of [
    [-0.94, 0.1],
    [0.02, 0.07],
    [0.94, 0.1],
  ] as const) {
    const rail = kit.box(`wall.gallery.door.rail.${ly}`, 0.045, lh, 1.0, mats.steel, scene, leaf);
    rail.position = new Vector3(0, ly, 0.55);
  }
  const lite = kit.box("wall.gallery.doorlite", 0.016, 1.7, 0.94, galleryGlass, scene, leaf);
  lite.position = new Vector3(0, 0.06, 0.55);
  registry.register("wall.gallery.doorlite", lite);
  const kick = kit.box("wall.gallery.door.kick", 0.05, 0.26, 1.0, mats.steel, scene, leaf);
  kick.position = new Vector3(0, -0.8, 0.55);
  const lever = kit.box("wall.gallery.door.lever", 0.16, 0.035, 0.045, mats.steel, scene, leaf);
  lever.position = new Vector3(-0.06, -0.52, 0.94);
  const lever2 = kit.box("wall.gallery.door.lever2", 0.16, 0.035, 0.045, mats.steel, scene, leaf);
  lever2.position = new Vector3(0.06, -0.52, 0.94);
  // threshold sill across the bay base — a real lip under the leaf
  const sill = kit.box("dress.gal.sill", 0.1, 0.022, GDOOR_Z1 - GDOOR_Z0 - 0.06, mats.steel, scene, root);
  sill.position = new Vector3(C.xHalf, 0.011, (GDOOR_Z0 + GDOOR_Z1) / 2);
  // personnel plaque on the corridor face — AUTHORIZED PERSONNEL
  const plaque = kit.plane("wall.gallery.door.plaque", 0.52, 0.15, mats.sign.get("sign.gallery")!, scene);
  plaque.parent = leaf;
  plaque.position = new Vector3(-0.028, 0.34, 0.55);
  plaque.rotation.y = Math.PI / 2; // face -x (corridor)
  kit.collider("wall.gallery.door.col", 0.07, 2.0, 1.1, new Vector3(0, 0, 0.55), scene, leaf);
  // venetian blinds drawn down over one bay — the only bay you can't
  // read the room through; child of the glass so gallery anomalies
  // carry it
  const blind = kit.plane("wall.gallery.blind", 2.8, 1.9, mats.blinds, scene);
  blind.parent = glass;
  blind.position = new Vector3(0.08, 0, 0.75);
  blind.rotation.y = -Math.PI / 2;
  registry.register("wall.gallery.blind", blind);
  const galleryBack = kit.box("wall.gallery.back", 0.1, 3.0, 12, mats.wallPanel, scene, root);
  galleryBack.position = new Vector3(C.xHalf + 1.4, 1.5, 26);
  // baseline reading-room interior behind the smoked glass — dark
  // furniture silhouettes + one lit cove line inside the visible band.
  // The room gets its own paint + office-enamel materials: shared
  // steel/rubber read as void inside (same trap as the records bank)
  const galWall = new StandardMaterial("mat.gal.wall", scene);
  galWall.diffuseColor = new Color3(0.34, 0.33, 0.3);
  galWall.specularColor = new Color3(0.02, 0.02, 0.02);
  // These finishes sit directly behind the observation glass. Use the same
  // environment-lit response as the corridor's metal and stone so cabinets
  // read as satin powder-coated steel and desks as worn laminate, rather than
  // flat diffuse blocks with hard plastic highlights.
  const galEnamel = new PBRMaterial("mat.gal.enamel", scene);
  galEnamel.albedoColor = new Color3(0.36, 0.35, 0.31);
  galEnamel.metallic = 0.38;
  galEnamel.roughness = 0.72;
  galEnamel.environmentIntensity = 0.5;
  galEnamel.bumpTexture = tex.concreteBump;
  galEnamel.bumpTexture.level = 0.16;
  const galLaminate = new PBRMaterial("mat.gal.laminate", scene);
  galLaminate.albedoColor = new Color3(0.24, 0.205, 0.16);
  galLaminate.metallic = 0.02;
  galLaminate.roughness = 0.76;
  galLaminate.environmentIntensity = 0.38;
  galLaminate.bumpTexture = tex.concreteBump;
  galLaminate.bumpTexture.level = 0.1;
  const galChairFabric = new PBRMaterial("mat.gal.chairFabric", scene);
  galChairFabric.albedoColor = new Color3(0.22, 0.23, 0.22);
  galChairFabric.metallic = 0;
  galChairFabric.roughness = 0.94;
  galChairFabric.environmentIntensity = 0.24;
  const chairFabricRelief = tex.concreteBump.clone() as Texture;
  chairFabricRelief.uScale = 16;
  chairFabricRelief.vScale = 16;
  chairFabricRelief.level = 0.07;
  galChairFabric.bumpTexture = chairFabricRelief;
  const galFloor = kit.box("dress.gal.floor", 1.35, 0.08, 12, mats.concrete, scene, root);
  galFloor.position = new Vector3(C.xHalf + 0.75, -0.02, 26);
  const galCeil = kit.box("dress.gal.ceil", 1.35, 0.08, 12, galWall, scene, root);
  galCeil.position = new Vector3(C.xHalf + 0.75, C.height + 0.02, 26);
  // Recessed office troffers give the desks and room envelope enough local
  // light to read through the smoke glass without brightening the corridor.
  const galleryTrofferLit = mats.trofferLit.clone("mat.trofferLit.gallery");
  galleryTrofferLit.emissiveColor = mats.trofferLit.emissiveColor.scale(0.18);
  const galleryFillLights: PointLight[] = [];
  for (const [index, lightZ] of [22.5, 26.5, 30].entries()) {
    const fixture = kit.troffer(
      `troffer.gallery.${index}`,
      galleryTrofferLit,
      mats.trofferLouver,
      scene,
      root,
      registry,
    );
    fixture.position = new Vector3(C.xHalf + 0.675, C.height - 0.02, lightZ);
    const fill = new PointLight(
      `light.gallery.${index}`,
      new Vector3(C.xHalf + 0.675, C.height - 0.2, lightZ),
      scene,
    );
    fill.diffuse = new Color3(0.94, 0.92, 0.84);
    // Broad ceiling diffusers should illuminate the room without behaving
    // like tiny bare bulbs reflected in the smoked gallery glazing.
    fill.specular = new Color3(0.02, 0.02, 0.018);
    fill.intensity = 0.5;
    fill.range = 5.0;
    fill.falloffType = PointLight.FALLOFF_PHYSICAL;
    galleryFillLights.push(fill);
  }
  const galCabLabel = new StandardMaterial("mat.gal.cabLabel", scene);
  galCabLabel.diffuseColor = new Color3(0.72, 0.7, 0.64);
  galCabLabel.specularColor = new Color3(0.05, 0.05, 0.045);
  for (const dz of [-6, 6]) {
    const gside = kit.box(`dress.gal.side.${dz}`, 1.35, C.height, 0.1, galWall, scene, root);
    gside.position = new Vector3(C.xHalf + 0.75, C.height / 2, 26 + dz);
  }
  for (const cz of [22, 24.5, 29.5]) {
    const cabX = C.xHalf + 1.15;
    const gcab = kit.box(`dress.gal.cab.${cz}`, 0.32, 1.9, 1.5, galEnamel, scene, root);
    gcab.position = new Vector3(cabX, 0.95, cz);
    // The cabinet fronts face the glass: shallow inset doors, a recessed
    // plinth, flush pulls, and inventory plates break up the large bare
    // metal faces at the corridor's closest viewing distance.
    const frontX = cabX - 0.17;
    const plinth = kit.box(`dress.gal.cab.plinth.${cz}`, 0.28, 0.12, 1.34, mats.rubber, scene, root);
    plinth.position = new Vector3(cabX - 0.015, 0.12, cz);
    for (const side of [-1, 1]) {
      const doorZ = cz + side * 0.375;
      const door = kit.box(`dress.gal.cab.door.${cz}.${side}`, 0.012, 1.62, 0.72, galEnamel, scene, root);
      door.position = new Vector3(frontX, 1.04, doorZ);
      const pull = kit.box(`dress.gal.cab.pull.${cz}.${side}`, 0.022, 0.16, 0.022, mats.steel, scene, root);
      pull.position = new Vector3(frontX - 0.014, 1.03, cz + side * 0.055);
      const label = kit.box(`dress.gal.cab.label.${cz}.${side}`, 0.01, 0.09, 0.2, mats.steel, scene, root);
      label.position = new Vector3(frontX - 0.008, 1.55, doorZ);
      const labelCard = kit.box(
        `dress.gal.cab.labelCard.${cz}.${side}`,
        0.008,
        0.052,
        0.14,
        galCabLabel,
        scene,
        root,
      );
      labelCard.position = new Vector3(frontX - 0.014, 1.55, doorZ);
    }
    const centerSeam = kit.box(`dress.gal.cab.seam.${cz}`, 0.006, 1.61, 0.01, mats.rubber, scene, root);
    centerSeam.position = new Vector3(frontX - 0.008, 1.04, cz);
  }
  for (const dz of [22.5, 26.5, 30]) {
    // Keep real chair clearance behind the desk and a hand gap to the
    // storage fronts. The previous position let the worktops intersect both.
    const deskX = C.xHalf + 0.56;
    const desk = kit.roundedBox(`dress.gal.desk.${dz}`, 0.58, 0.055, 1.5, galLaminate, scene, root, 3);
    desk.position = new Vector3(deskX, 0.74, dz);
    const modestyPanel = kit.box(`dress.gal.desk.panel.${dz}`, 0.025, 0.22, 1.1, galEnamel, scene, root);
    modestyPanel.position = new Vector3(deskX - 0.02, 0.6, dz);
    for (const lx of [-0.22, 0.22]) {
      for (const lz of [-0.62, 0.62]) {
        const leg = kit.roundedBox(
          `dress.gal.desk.leg.${dz}.${lx}.${lz}`,
          0.035,
          0.7,
          0.035,
          mats.steel,
          scene,
          root,
          2,
        );
        leg.position = new Vector3(deskX + lx, 0.37, dz + lz);
      }
    }

    // A compact upholstered task chair with a separate back, arm supports,
    // five-spoke base and small casters. The glass wall makes the furniture
    // silhouette unusually visible from the passenger corridor.
    const chairX = C.xHalf + 1.12;
    const chairZ = dz + 0.3;
    const seat = CreateSphere(`dress.gal.chair.seat.${dz}`, { diameter: 1, segments: 16 }, scene);
    seat.material = galChairFabric;
    seat.parent = root;
    seat.scaling.set(0.2, 0.043, 0.21);
    seat.position = new Vector3(chairX, 0.5, chairZ);
    const back = CreateSphere(`dress.gal.chair.back.${dz}`, { diameter: 1, segments: 16 }, scene);
    back.material = galChairFabric;
    back.parent = root;
    back.scaling.set(0.0375, 0.215, 0.2);
    back.position = new Vector3(chairX + 0.16, 0.76, chairZ);
    back.rotation.z = -0.06;
    const support = kit.roundedBox(
      `dress.gal.chair.support.${dz}`,
      0.025,
      0.37,
      0.025,
      mats.steel,
      scene,
      root,
      2,
    );
    support.position = new Vector3(chairX + 0.13, 0.52, chairZ);
    for (const side of [-1, 1]) {
      const armPost = kit.roundedBox(
        `dress.gal.chair.armPost.${dz}.${side}`,
        0.045,
        0.14,
        0.045,
        mats.steel,
        scene,
        root,
        2,
      );
      armPost.position = new Vector3(chairX + 0.055, 0.62, chairZ + side * 0.225);
      const armPad = kit.roundedBox(
        `dress.gal.chair.armPad.${dz}.${side}`,
        0.25,
        0.045,
        0.075,
        galChairFabric,
        scene,
        root,
        3,
      );
      armPad.position = new Vector3(chairX + 0.055, 0.71, chairZ + side * 0.225);
    }
    const gasLift = CreateCylinder(
      `dress.gal.chair.lift.${dz}`,
      { diameter: 0.035, height: 0.29, tessellation: 8 },
      scene,
    );
    gasLift.material = mats.steel;
    gasLift.parent = root;
    gasLift.position = new Vector3(chairX - 0.02, 0.31, chairZ);
    for (let spoke = 0; spoke < 5; spoke++) {
      const angle = (spoke * Math.PI * 2) / 5;
      const foot = kit.roundedBox(
        `dress.gal.chair.foot.${dz}.${spoke}`,
        0.28,
        0.022,
        0.025,
        mats.steel,
        scene,
        root,
        2,
      );
      foot.position = new Vector3(chairX - 0.02, 0.17, chairZ);
      foot.rotation.y = angle;
      const caster = CreateCylinder(
        `dress.gal.chair.caster.${dz}.${spoke}`,
        { diameter: 0.055, height: 0.042, tessellation: 8 },
        scene,
      );
      caster.material = mats.rubber;
      caster.parent = root;
      caster.position = new Vector3(
        chairX - 0.02 + Math.cos(angle) * 0.14,
        0.11,
        chairZ - Math.sin(angle) * 0.14,
      );
      // Cylinders are authored on local Y. Tip the wheel axis onto the
      // floor, then turn it tangent to this spoke so each wheel can roll
      // radially away from the central hub.
      caster.rotation.set(Math.PI / 2, angle, 0);
    }
  }
  // lit cove at the back — inside the glass band (y 0.5–2.5), the line
  // that makes the room read as occupied space, not void
  // NOTE: named dress.gal* (no dot) — dress.gal. is a merge prefix and these
  // stay anomaly-reachable via the wall.gallery.* registrations
  const galleryCoveMat = mats.trofferLit.clone("mat.trofferLit.galleryCove");
  galleryCoveMat.emissiveTexture = null;
  galleryCoveMat.diffuseTexture = null;
  galleryCoveMat.emissiveColor = new Color3(0.3, 0.26, 0.2);
  galleryCoveMat.diffuseColor = new Color3(0.3, 0.26, 0.2);
  const gcove = kit.box("dress.galcove", 0.06, 0.05, 11.4, galleryCoveMat, scene, root);
  gcove.position = new Vector3(C.xHalf + 1.3, 2.36, 26);
  // one desk carries a lit monitor face toward the glass — the
  // occupied-room cue at walking distance
  const gmon = kit.box("dress.galmonitor", 0.02, 0.26, 0.38, mats.trofferLit, scene, root);
  gmon.position = new Vector3(C.xHalf + 0.46, 0.88, 26.5);
  // a warm desk lamp left on — a point of light deeper in the room
  // than the monitor, reads through the dark panes as depth
  const glamp = kit.box("dress.gallamp", 0.05, 0.06, 0.05, mats.trofferLit, scene, root);
  glamp.position = new Vector3(C.xHalf + 0.52, 0.82, 24.2);
  // the near screen carries live terminal text — mat.terminal rewrites
  // with the airlock screens, so terminal.advisory leaks into the room
  gmon.material = mats.terminal;
  // a second workstation's dim screen + a dead third — the occupied-room
  // reads through the smoked panes as a row of screens, not one blob
  const dimMonMat = new StandardMaterial("mat.gal.dimmon", scene);
  dimMonMat.diffuseColor = new Color3(0.1, 0.11, 0.12);
  dimMonMat.emissiveColor = new Color3(0.3, 0.34, 0.34);
  const gd2 = kit.box("dress.gal.monitor.dim", 0.02, 0.24, 0.34, dimMonMat, scene, root);
  gd2.position = new Vector3(C.xHalf + 0.46, 0.88, 22.5);
  const gd3 = kit.box("dress.gal.monitor.off", 0.02, 0.24, 0.34, mats.rubber, scene, root);
  gd3.position = new Vector3(C.xHalf + 0.46, 0.88, 30);
  // keyboards + paper clutter on the desk tops
  const galPaper = new StandardMaterial("mat.gal.paper", scene);
  galPaper.zOffset = -2;
  galPaper.diffuseColor = new Color3(0.72, 0.7, 0.64);
  galPaper.emissiveColor = new Color3(0.07, 0.065, 0.05);
  for (const dz of [22.5, 26.5, 30]) {
    const kb = kit.box(`dress.gal.kb.${dz}`, 0.26, 0.02, 0.1, mats.steel, scene, root);
    kb.position = new Vector3(C.xHalf + 0.56, 0.75, dz - 0.25);
    const stk = kit.box(`dress.gal.paper.${dz}`, 0.12, 0.035, 0.16, galPaper, scene, root);
    stk.position = new Vector3(C.xHalf + 0.62, 0.76, dz + 0.4);
  }
  // pinboard on the back wall — cork slab + pinned sheets in a loose grid
  const gboard = kit.box("dress.gal.board", 0.04, 0.8, 1.3, mats.rubber, scene, root);
  gboard.position = new Vector3(C.xHalf + 1.33, 1.7, 24.5);
  for (const [by, bz] of [
    [1.55, 24.05],
    [1.78, 24.3],
    [1.62, 24.85],
    [1.85, 24.95],
  ] as const) {
    const pin = kit.box(`dress.gal.pin.${by}.${bz}`, 0.015, 0.2, 0.16, galPaper, scene, root);
    pin.position = new Vector3(C.xHalf + 1.29, by, bz);
  }
  // room dressing — the inspection reward for stepping inside: binder
  // shelf over the south desks, a coat left on the rail, waste bin, a
  // mug on the near desk. dress.gal. names fold into the static merge
  for (const sy of [1.9, 2.25]) {
    const shelf = kit.box(`dress.gal.shelf.${sy}`, 0.28, 0.04, 3.4, galEnamel, scene, root);
    shelf.position = new Vector3(C.xHalf + 1.16, sy, 29.9);
  }
  for (let i = 0; i < 7; i++) {
    const binder = kit.box(
      `dress.gal.binder.${i}`,
      0.2,
      0.28,
      0.09,
      i % 3 === 0 ? mats.cabinetRed : i % 3 === 1 ? galPaper : mats.rubber,
      scene,
      root,
    );
    binder.position = new Vector3(C.xHalf + 1.18, 2.08, 28.6 + i * 0.34 + (i % 2) * 0.05);
  }
  // coat rail + one coat left hanging on the north side wall
  const rail = kit.box("dress.gal.rail", 0.03, 0.03, 0.5, mats.steel, scene, root);
  rail.position = new Vector3(C.xHalf + 1.05, 1.78, 20.14);
  for (const side of [-1, 1]) {
    const bracket = kit.roundedBox(
      `dress.gal.rail.bracket.${side}`,
      0.3,
      0.025,
      0.025,
      mats.steel,
      scene,
      root,
      2,
    );
    bracket.position = new Vector3(C.xHalf + 1.2, 1.78, 20.14 + side * 0.22);
  }
  const coatFabric = new PBRMaterial("mat.gal.coatFabric", scene);
  const coatWeave = new DynamicTexture("tex.gal.coatWeave", { width: 256, height: 256 }, scene, true);
  const coatWeaveContext = coatWeave.getContext() as unknown as CanvasRenderingContext2D;
  const coatWeaveRng = new RngStream("loop.dressing", runSeed, "gallery-coat-weave");
  const coatPixels = coatWeaveContext.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const index = (y * 256 + x) * 4;
      const warp = x % 4 < 2 ? 3 : -3;
      const weft = y % 4 < 2 ? 2 : -2;
      const fiber = warp + weft + (coatWeaveRng.draw() - 0.5) * 8;
      coatPixels.data[index] = 116 + fiber;
      coatPixels.data[index + 1] = 82 + fiber;
      coatPixels.data[index + 2] = 54 + fiber;
      coatPixels.data[index + 3] = 255;
    }
  }
  coatWeaveContext.putImageData(coatPixels, 0, 0);
  coatWeave.update(false);
  coatWeave.wrapU = Texture.WRAP_ADDRESSMODE;
  coatWeave.wrapV = Texture.WRAP_ADDRESSMODE;
  coatFabric.albedoTexture = coatWeave;
  coatFabric.albedoColor = Color3.White();
  coatFabric.metallic = 0;
  coatFabric.roughness = 0.94;
  coatFabric.environmentIntensity = 0.3;
  const coatRelief = tex.concreteBump.clone() as Texture;
  coatRelief.uScale = 28;
  coatRelief.vScale = 28;
  coatRelief.level = 0.045;
  coatFabric.bumpTexture = coatRelief;
  const coatX = C.xHalf + 1.05;
  const coatZ = 20.18;
  const coatProfile = [
    { y: -0.34, halfWidth: 0.17 },
    { y: -0.3, halfWidth: 0.185 },
    { y: -0.17, halfWidth: 0.155 },
    { y: 0.08, halfWidth: 0.16 },
    { y: 0.25, halfWidth: 0.19 },
    { y: 0.32, halfWidth: 0.22 },
    { y: 0.35, halfWidth: 0.075 },
  ];
  const coatPositions: number[] = [];
  const coatNormals: number[] = [];
  const coatUvs: number[] = [];
  const coatIndices: number[] = [];
  const coatIndex = (side: number, row: number, col: number) => side * coatProfile.length * 3 + row * 3 + col;
  for (let side = 0; side < 2; side++) {
    for (let row = 0; row < coatProfile.length; row++) {
      const section = coatProfile[row]!;
      for (let col = 0; col < 3; col++) {
        const z = (col - 1) * section.halfWidth;
        const roundedFront = col === 1 ? -0.004 : 0;
        const x = side === 0 ? -0.054 + roundedFront : 0.054 - roundedFront;
        coatPositions.push(x, section.y, z);
        coatUvs.push(col / 2, row / (coatProfile.length - 1));
      }
    }
  }
  for (let row = 0; row < coatProfile.length - 1; row++) {
    for (let col = 0; col < 2; col++) {
      const frontA = coatIndex(0, row, col);
      const frontB = frontA + 1;
      const frontC = frontA + 3;
      const frontD = frontC + 1;
      coatIndices.push(frontA, frontB, frontC, frontB, frontD, frontC);
      const backA = coatIndex(1, row, col);
      const backB = backA + 1;
      const backC = backA + 3;
      const backD = backC + 1;
      coatIndices.push(backA, backC, backB, backB, backC, backD);
    }
    const frontLeft = coatIndex(0, row, 0);
    const backLeft = coatIndex(1, row, 0);
    const frontLeftNext = coatIndex(0, row + 1, 0);
    const backLeftNext = coatIndex(1, row + 1, 0);
    coatIndices.push(frontLeft, frontLeftNext, backLeft, backLeft, frontLeftNext, backLeftNext);
    const frontRight = coatIndex(0, row, 2);
    const backRight = coatIndex(1, row, 2);
    const frontRightNext = coatIndex(0, row + 1, 2);
    const backRightNext = coatIndex(1, row + 1, 2);
    coatIndices.push(frontRight, backRight, frontRightNext, backRight, backRightNext, frontRightNext);
  }
  const frontBottomLeft = coatIndex(0, 0, 0);
  const frontBottomRight = coatIndex(0, 0, 2);
  const backBottomLeft = coatIndex(1, 0, 0);
  const backBottomRight = coatIndex(1, 0, 2);
  coatIndices.push(
    frontBottomLeft,
    backBottomLeft,
    frontBottomRight,
    backBottomLeft,
    backBottomRight,
    frontBottomRight,
  );
  const top = coatProfile.length - 1;
  const frontTopLeft = coatIndex(0, top, 0);
  const frontTopRight = coatIndex(0, top, 2);
  const backTopLeft = coatIndex(1, top, 0);
  const backTopRight = coatIndex(1, top, 2);
  coatIndices.push(frontTopLeft, frontTopRight, backTopLeft, frontTopRight, backTopRight, backTopLeft);
  VertexData.ComputeNormals(coatPositions, coatIndices, coatNormals);
  const coatTorso = new Mesh("dress.gal.coat.torso", scene);
  const coatData = new VertexData();
  coatData.positions = coatPositions;
  coatData.indices = coatIndices;
  coatData.normals = coatNormals;
  coatData.uvs = coatUvs;
  coatData.applyToMesh(coatTorso, false);
  coatTorso.material = coatFabric;
  coatTorso.parent = root;
  coatTorso.position = new Vector3(coatX, 1.32, coatZ);
  const coatHangerMat = new StandardMaterial("mat.gal.coatHanger", scene);
  coatHangerMat.diffuseColor = new Color3(0.16, 0.105, 0.058);
  coatHangerMat.specularColor = new Color3(0.035, 0.026, 0.018);
  for (const side of [-1, 1]) {
    const sleeve = CreateSphere(`dress.gal.coat.sleeve.${side}`, { diameter: 1, segments: 16 }, scene);
    sleeve.material = coatFabric;
    sleeve.parent = root;
    sleeve.scaling.set(0.056, 0.072, 0.22);
    sleeve.position = new Vector3(coatX, 1.39, coatZ + side * 0.2);
    sleeve.rotation.x = side * 0.38;

    const hangerArm = kit.roundedBox(
      `dress.gal.coat.hangerArm.${side}`,
      0.009,
      0.009,
      0.22,
      coatHangerMat,
      scene,
      root,
      2,
    );
    hangerArm.position = new Vector3(coatX, 1.68, coatZ + side * 0.095);
    hangerArm.rotation.x = side * 0.7;
  }
  const hangerNeck = CreateCylinder(
    "dress.gal.coat.hangerNeck",
    { diameter: 0.009, height: 0.1, tessellation: 8 },
    scene,
  );
  hangerNeck.material = mats.steel;
  hangerNeck.parent = root;
  hangerNeck.position = new Vector3(coatX, 1.75, coatZ);
  // A restrained front placket and buttons keep the coat readable at the
  // glass distance without turning it into a high contrast silhouette.
  const coatButtonMat = new StandardMaterial("mat.gal.coatButton", scene);
  coatButtonMat.diffuseColor = new Color3(0.055, 0.04, 0.028);
  coatButtonMat.specularColor = new Color3(0.025, 0.022, 0.018);
  for (let button = 0; button < 4; button++) {
    const fastener = CreateSphere(`dress.gal.coat.button.${button}`, { diameter: 0.012, segments: 8 }, scene);
    fastener.material = coatButtonMat;
    fastener.parent = root;
    fastener.position = new Vector3(coatX - 0.064, 1.5 - button * 0.12, coatZ);
  }
  const pocketMat = new PBRMaterial("mat.gal.coatPocket", scene);
  pocketMat.albedoColor = new Color3(0.34, 0.22, 0.14);
  pocketMat.metallic = 0;
  pocketMat.roughness = 0.96;
  for (const side of [-1, 1]) {
    const pocket = kit.roundedBox(
      `dress.gal.coat.pocket.${side}`,
      0.012,
      0.055,
      0.11,
      pocketMat,
      scene,
      root,
      3,
    );
    pocket.position = new Vector3(coatX - 0.06, 1.26, coatZ + side * 0.105);
  }
  // waste bin + a mug on the desk by the door
  const bin = kit.box("dress.gal.bin", 0.24, 0.34, 0.24, mats.rubber, scene, root);
  bin.position = new Vector3(C.xHalf + 0.35, 0.17, 31.2);
  const mug = kit.box("dress.gal.mug", 0.07, 0.1, 0.07, mats.cabinetRed, scene, root);
  mug.position = new Vector3(C.xHalf + 0.6, 0.79, 26.3);
  registry.register("wall.gallery.cove", gcove);
  registry.register("wall.gallery.monitor", gmon);
  registry.register("wall.gallery.lamp", glamp);
  registry.register("wall.gallery.back", galleryBack);
  // interior shell colliders — sealed regardless of the leaf: the room
  // becomes walkable only through the doorway itself, in the pocket
  // between the furniture rows (z 27.3–28.9)
  colliders.push(
    kit.collider(
      "gal.col.back",
      0.12,
      C.height,
      12,
      new Vector3(C.xHalf + 1.34, C.height / 2, 26),
      scene,
      root,
    ),
  );
  for (const sz of [20, 32]) {
    colliders.push(
      kit.collider(
        `gal.col.side.${sz}`,
        1.4,
        C.height,
        0.12,
        new Vector3(C.xHalf + 0.75, C.height / 2, sz),
        scene,
        root,
      ),
    );
  }
  for (const [cz0, cz1] of [
    [20.5, 27.3],
    [28.9, 31.6],
  ] as const) {
    colliders.push(
      kit.collider(
        `gal.col.furn.${cz0}`,
        0.95,
        1.3,
        cz1 - cz0,
        new Vector3(C.xHalf + 0.95, 0.65, (cz0 + cz1) / 2),
        scene,
        root,
      ),
    );
  }
  // wall.right.2 splits around the staff room doorway (z 39.2–40.6) —
  // same recipe as the archives cut on the west bank
  // wall.right.2a splits again at the supply cage mouth (z 33.8–36.2) —
  // the recess is sealed by its own collider but the face must be open
  addWallRun("wall.right.2a", 1, 32, 33.8, clinicWall);
  addWallRun("wall.right.2a2", 1, 36.2, SR_Z0, clinicWall);
  addWallRun("wall.right.2b", 1, SR_Z1, LOB_Z0);
  {
    const srHead = kit.box(
      "dress.staffroom.header",
      0.12,
      C.height - 2.02,
      SR_Z1 - SR_Z0 + 0.06,
      mats.wallPanel,
      scene,
      root,
    );
    srHead.position = new Vector3(C.xHalf, 2.02 + (C.height - 2.02) / 2, (SR_Z0 + SR_Z1) / 2);
    colliders.push(
      kit.collider(
        "staffroom.headerCol",
        0.14,
        C.height - 1.98,
        SR_Z1 - SR_Z0 + 0.1,
        srHead.position.clone(),
        scene,
        root,
      ),
    );
  }
  addWallRun("wall.right.2.s", 1, LOB_Z1, 55);
  buildWallJoints();

  // continuous colliders per wall (glass section collides too); the west
  // wall splits around the S-2 bay mouth (z 46.2–49.4) so you can walk in,
  // and the east wall splits at the gallery door bay (z 27.5–28.7) so the
  // leaf's own collider owns the doorway
  for (const sx of [-1, 1]) {
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, ARCH_Z0],
            [ARCH_Z1, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            [WASH_Z1, GDOOR_Z0],
            [GDOOR_Z1, SR_Z0],
            [SR_Z1, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      colliders.push(
        kit.collider(
          `wall.col.${sx}.${i}`,
          0.12,
          C.height,
          s1 - s0,
          new Vector3(sx * C.xHalf, C.height / 2, (s0 + s1) / 2),
          scene,
          root,
        ),
      );
    });
  }

  // ─── ceiling troffers (4 light zones) ─────────────────────────────
  const zones: LightZone[] = [];
  const BASE_ZONE_FILL = 1.4;
  const zoneDefs = [
    { name: "entry", z0: 0, z1: 14, tint: [1.0, 0.95, 0.85] as const },
    { name: "gallery", z0: 14, z1: 32, tint: [1.0, 0.94, 0.83] as const },
    // the clinic stretch runs a touch cooler — fluorescent wing off a
    // service intake reads institutional, not warm
    { name: "clinic", z0: 32, z1: 46, tint: [0.96, 0.97, 0.9] as const },
    { name: "junction", z0: 46, z1: 55, tint: [1.0, 0.93, 0.8] as const },
  ];
  const moteAnchors: { x: number; z: number; zi: number }[] = [];
  for (let zi = 0; zi < zoneDefs.length; zi++) {
    const zd = zoneDefs[zi];
    if (!zd) continue;
    const troffers: AbstractMesh[] = [];
    const shafts: TransformNode[] = [];
    const shaftRoot = new TransformNode(`shaft.zone.${zi}`, scene);
    shaftRoot.parent = root;
    const shaftPlanes: Mesh[] = [];
    const fixtureLights: PointLight[] = [];
    for (let z = zd.z0 + 2.5; z < zd.z1; z += 4) {
      for (const x of trofferRows) {
        moteAnchors.push({ x, z, zi });
        const t = kit.troffer(
          `troffer.${zi}.${x > 0 ? "r" : "l"}.${z.toFixed(0)}`,
          mats.trofferLit,
          mats.trofferLouver,
          scene,
          root,
          registry,
        );
        t.position = new Vector3(x, C.height - 0.02, z);
        const diff = registry.mesh(t.name.replace(".frame", ""));
        troffers.push(diff);

        // The visible diffuser is self-lit, so point-light variation alone
        // barely changes its appearance. Give each targetable panel a
        // matching stable emission level and fluorescent color.
        const fixtureHash = Math.sin((zi + 1) * 12.9898 + z * 78.233 + x * 37.719) * 43758.5453;
        const fixtureVariation = fixtureHash - Math.floor(fixtureHash);
        const outputScale = 0.7 + fixtureVariation * 0.6;
        const temperatureShift = (fixtureVariation - 0.5) * 0.12;
        const emitterMaterial = mats.trofferLit.clone(
          `mat.trofferLit.${zi}.${x}.${z.toFixed(0)}`,
        ) as StandardMaterial;
        emitterMaterial.emissiveColor = new Color3(
          mats.trofferLit.emissiveColor.r * (1 + temperatureShift),
          mats.trofferLit.emissiveColor.g,
          mats.trofferLit.emissiveColor.b * (1 - temperatureShift),
        ).scale(outputScale);
        diff.material = emitterMaterial;

        // Crossed, low-alpha dust shafts. They share a zone parent so the
        // light anomalies can disable the whole field with one transform.
        for (const ry of [0, Math.PI / 2]) {
          const p = CreatePlane(
            `shaft.${diff.name}.${ry === 0 ? "z" : "x"}`,
            { width: 0.85, height: 2.45 },
            scene,
          );
          p.material = mats.lightShaft;
          p.position.set(x, 1.55, z);
          p.rotation.y = ry;
          shaftPlanes.push(p);
        }

        // Put a compact light source at each diffuser. The old zone lamp
        // carried almost all of the corridor illumination from the zone's
        // midpoint, so every tile received nearly the same broad wash. These
        // overlapping local pools preserve the zone control while giving
        // the fixtures believable distance falloff along walls and floor.
        const fixtureLight = new PointLight(
          `light.fixture.${zi}.${x > 0 ? "r" : "l"}.${z.toFixed(0)}`,
          new Vector3(x, C.height - 0.12, z),
          scene,
        );
        // A luminaire's local pool follows inverse-square attenuation with a
        // smooth range cutoff. The old linear falloff kept distant wall tiles
        // as bright as the floor directly below each diffuser.
        fixtureLight.falloffType = PointLight.FALLOFF_GLTF;
        // Old fluorescent tubes and diffusers vary slightly across one
        // maintenance cycle. Give each fixture a stable output and tint so
        // the corridor avoids a perfectly repeated light-pool pattern while
        // keeping real flicker reserved for anomaly cues.
        fixtureLight.diffuse = new Color3(
          zd.tint[0] * (1 + temperatureShift),
          zd.tint[1],
          zd.tint[2] * (1 - temperatureShift),
        );
        fixtureLight.intensity = 8.6 * outputScale;
        fixtureLight.range = 7.2;
        fixtureLights.push(fixtureLight);
      }
    }
    const shaftBatch = Mesh.MergeMeshes(shaftPlanes, true, true, undefined, false, false);
    if (shaftBatch) {
      shaftBatch.name = `shaft.batch.${zi}`;
      shaftBatch.material = mats.lightShaft;
      shaftBatch.parent = shaftRoot;
      shaftBatch.freezeWorldMatrix();
      shafts.push(shaftRoot);
    } else {
      shaftRoot.dispose();
      for (const plane of shaftPlanes) plane.dispose();
    }
    const point = new PointLight(
      `light.zone.${zd.name}`,
      new Vector3(0, C.height - 0.25, (zd.z0 + zd.z1) / 2),
      scene,
    );
    point.diffuse = new Color3(zd.tint[0], zd.tint[1], zd.tint[2]);
    // Keep the zone source as a restrained bounce fill. The local troffer
    // lights should create the visible pools; a long-range zone wash made
    // every tile equally bright and flattened the ceiling's practical light.
    point.intensity = BASE_ZONE_FILL;
    point.range = (zd.z1 - zd.z0) * 0.5 + 3.8;
    zones.push({
      name: zd.name,
      point,
      troffers,
      shafts,
      z0: zd.z0,
      z1: zd.z1,
      baseDiffuse: point.diffuse.clone(),
      extraLights: fixtureLights,
    });
    // lighting anomalies address zones by name through the registry
    registry.register(point.name, point as unknown as AbstractMesh);
  }

  // a faint lamp inside the gallery room — makes the space read as
  // occupied through the smoked panes, silhouettes the furniture when
  // you're inside, and spills a lit wedge through the doorway when the
  // leaf stands open; dies with the zone's kills
  const galLight = new PointLight("light.gallery", new Vector3(C.xHalf + 0.7, 1.9, 27.0), scene);
  galLight.diffuse = new Color3(0.95, 0.82, 0.6);
  // Three recessed troffers already carry the room's broad fill. Keep this
  // low-level interior source close to its fixture so it suggests occupied
  // depth without drawing a hard white point reflection across the glass.
  galLight.intensity = 0.35;
  galLight.range = 4.5;
  galLight.falloffType = PointLight.FALLOFF_PHYSICAL;
  const galleryZone = zones.find((z) => z.name === "gallery");
  if (galleryZone) {
    galleryZone.extraLights.push(galLight, ...galleryFillLights);
    // the room's lit cove + desk lamp are trofferLit — they die with
    // the zone like every other fixture face. The monitors keep their
    // own materials (a dead zone can still have live screens)
    galleryZone.troffers.push(gcove, glamp);
  }
  registry.register("light.gallery", galLight as unknown as AbstractMesh);

  // ─── S-2 machinery bay — a real recess in the west wall ───────────
  // The junction sign promises a service space; now it's walkable. The
  // extraction machine sits inside on service concrete, pipes run the
  // bay's back and drop into it, and a caged bulkhead lamp burns over
  // the works. Shell meshes are junction.bay.* (static merge); colliders
  // make the mouth a real doorway.
  {
    const bayW = BAY_Z1 - BAY_Z0;
    const backFace = -C.xHalf - BAY_DEPTH; // interior back face
    // wall continues over the mouth — header + a steel lintel edge so
    // the opening reads as a finished service aperture, not a void
    const bayHeader = kit.box("junction.bay.header", 0.12, 0.7, bayW + 0.24, mats.wallPanel, scene, root);
    bayHeader.position = new Vector3(-C.xHalf, C.height - 0.35, BAY_ZC);
    const bayLintel = kit.box("junction.bay.lintel", 0.06, 0.08, bayW + 0.26, mats.steel, scene, root);
    bayLintel.position = new Vector3(-C.xHalf + 0.06, C.height - 0.72, BAY_ZC);
    // Folded steel jamb covers close the exposed concrete returns at the
    // service-bay mouth. Their face legs span the wall thickness and meet
    // the head lintel, so the recess reads as a finished access opening.
    const jambParts: kit.BoxPart[] = [];
    const jambFasteners: kit.BoxPart[] = [];
    for (const jambZ of [BAY_Z0 + 0.06, BAY_Z1 - 0.06]) {
      jambParts.push({
        x: -C.xHalf,
        y: (C.height - 0.76) / 2,
        z: jambZ,
        w: 0.12,
        h: C.height - 0.76,
        d: 0.035,
      });
      for (const fastenerY of [0.18, 1.12, 2.06]) {
        jambFasteners.push({
          x: -C.xHalf + 0.064,
          y: fastenerY,
          z: jambZ,
          w: 0.008,
          h: 0.014,
          d: 0.014,
        });
      }
    }
    kit.boxBatch("dress.dframe.junction.bay.jamb", jambParts, mats.steel, scene, root);
    kit.boxBatch("dress.dframe.junction.bay.fastener", jambFasteners, mats.steel, scene, root);
    colliders.push(
      kit.collider(
        "junction.bay.headerCol",
        0.14,
        0.72,
        bayW + 0.24,
        bayHeader.position.clone(),
        scene,
        root,
      ),
    );
    // concrete cheeks + back — service-bay material break from the
    // corridor's panel walls
    for (const bz of [BAY_Z0, BAY_Z1]) {
      const cheek = kit.box(
        `junction.bay.cheek.${bz}`,
        BAY_DEPTH + 0.12,
        C.height,
        0.12,
        mats.concrete,
        scene,
        root,
      );
      cheek.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, C.height / 2, bz);
      colliders.push(
        kit.collider(
          `junction.bay.cheekCol.${bz}`,
          BAY_DEPTH + 0.14,
          C.height,
          0.14,
          cheek.position.clone(),
          scene,
          root,
        ),
      );
    }
    const bayBack = kit.box("junction.bay.back", 0.12, C.height, bayW + 0.24, mats.concrete, scene, root);
    bayBack.position = new Vector3(backFace - 0.06, C.height / 2, BAY_ZC);
    colliders.push(
      kit.collider(
        "junction.bay.backCol",
        0.14,
        C.height,
        bayW + 0.24,
        bayBack.position.clone(),
        scene,
        root,
      ),
    );
    const bayCeil = kit.box(
      "junction.bay.ceil",
      BAY_DEPTH + 0.3,
      0.1,
      bayW + 0.24,
      mats.ceiling,
      scene,
      root,
    );
    bayCeil.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, C.height + 0.05, BAY_ZC);
    // Carry the suspended mineral grid into the service recess. Two depth
    // bays and the short transverse tees keep its ceiling from reading as
    // a single dark slab behind the finished lintel.
    for (const x of [-C.xHalf - 0.3, -C.xHalf - 0.9]) {
      const tee = kit.box(`dress.ceilseam.bay.x.${x}`, bayW - 0.08, 0.018, 0.025, mats.steel, scene, root);
      tee.position = new Vector3(x, C.height - 0.006, BAY_ZC);
    }
    for (let z = BAY_Z0 + 0.6; z < BAY_Z1; z += 0.6) {
      const runner = kit.box(
        `dress.ceilrail.bay.z.${z.toFixed(2)}`,
        0.025,
        0.018,
        BAY_DEPTH - 0.06,
        mats.steel,
        scene,
        root,
      );
      runner.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, C.height - 0.006, z);
    }
    const backAngle = kit.box(`dress.ceilperim.bay.back`, 0.1, 0.025, bayW - 0.06, mats.steel, scene, root);
    backAngle.position = new Vector3(backFace + 0.05, C.height - 0.014, BAY_ZC);
    for (const bz of [BAY_Z0 + 0.05, BAY_Z1 - 0.05]) {
      const sideAngle = kit.box(
        `dress.ceilperim.bay.side.${bz}`,
        BAY_DEPTH - 0.06,
        0.025,
        0.1,
        mats.steel,
        scene,
        root,
      );
      sideAngle.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, C.height - 0.014, bz);
    }
    // services actually branch in — a conduit drop on the north cheek +
    // a run along the bay's back wall feeding a junction box (the corridor
    // tray/conduit gapped at the mouth for exactly this)
    const bayCond = kit.box("junction.bay.cond.drop", 0.04, 0.55, 0.04, mats.steel, scene, root);
    bayCond.position = new Vector3(-C.xHalf - 0.07, C.height - 0.28, BAY_Z0 + 0.3);
    const bayJbox = kit.box("junction.bay.cond.jbox", 0.09, 0.13, 0.08, mats.steel, scene, root);
    bayJbox.position = new Vector3(-C.xHalf - 0.07, C.height - 0.58, BAY_Z0 + 0.3);
    const bayRun = kit.box(
      "junction.bay.cond.run",
      0.04,
      0.04,
      BAY_Z1 - BAY_Z0 - 0.5,
      mats.steel,
      scene,
      root,
    );
    bayRun.position = new Vector3(-C.xHalf - BAY_DEPTH + 0.07, C.height - 0.42, BAY_ZC);

    const bayFloor = kit.box(
      "junction.bay.floor",
      BAY_DEPTH + 0.3,
      0.1,
      bayW + 0.24,
      mats.concrete,
      scene,
      root,
    );
    bayFloor.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, -0.05, BAY_ZC);
    colliders.push(
      kit.collider(
        "junction.bay.floorCol",
        BAY_DEPTH + 0.3,
        0.1,
        bayW + 0.24,
        bayFloor.position.clone(),
        scene,
        root,
      ),
    );
    // worn steel threshold across the mouth
    const baySill = kit.box("dress.threshold.bay", 0.07, 0.012, bayW + 0.2, mats.steel, scene, root);
    baySill.position = new Vector3(-C.xHalf + 0.05, 0.006, BAY_ZC);
    // baseboards wrap INTO the bay — a real opening trims its cheeks
    for (const [bz, direction] of [
      [BAY_Z0 + 0.06, 1],
      [BAY_Z1 - 0.06, -1],
    ] as const) {
      const skirt = kit.box(
        `junction.bay.skirt.${bz}`,
        BAY_DEPTH - 0.06,
        0.1,
        0.012,
        mats.skirting,
        scene,
        root,
      );
      skirt.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, 0.05, bz);
      const toe = kit.box(
        `baseboard.bay.toe.${bz}`,
        BAY_DEPTH - 0.06,
        0.018,
        0.028,
        mats.skirting,
        scene,
        root,
      );
      toe.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, 0.009, bz + direction * 0.008);
    }
    const bayBackFace = backFace;
    const bayBackSkirt = kit.box(
      "junction.bay.skirtBack",
      0.012,
      0.1,
      bayW - 0.2,
      mats.skirting,
      scene,
      root,
    );
    bayBackSkirt.position = new Vector3(bayBackFace + 0.006, 0.05, BAY_ZC);
    const bayBackToe = kit.box("baseboard.bay.backToe", 0.028, 0.018, bayW - 0.2, mats.skirting, scene, root);
    bayBackToe.position = new Vector3(bayBackFace + 0.014, 0.009, BAY_ZC);
    // caged bulkhead lamp high on the back wall — self-lit so it burns
    // in the bay's shade; rides the junction zone's kills/dips via
    // troffers (material swap) + extraLights (intensity scale)
    const cageLamp = kit.box("junction.bay.cage", 0.2, 0.12, 0.12, mats.rubber, scene, root);
    cageLamp.position = new Vector3(backFace + 0.1, 2.35, BAY_Z1 - 0.32);
    // dimmer dedicated emissive — full trofferLit blows to a white blob at
    // arm's length inside the bay (still zone-killed via junction.troffers)
    const bayLampMat = new StandardMaterial("mat.baylamp", scene);
    bayLampMat.diffuseColor = new Color3(0.32, 0.3, 0.26);
    bayLampMat.emissiveColor = new Color3(0.5, 0.42, 0.3);
    const cageGlass = kit.box("junction.baylamp", 0.05, 0.09, 0.16, bayLampMat, scene, root);
    cageGlass.position = new Vector3(backFace + 0.16, 2.35, BAY_Z1 - 0.32);
    for (const cy of [-0.03, 0.03]) {
      const bar = kit.box(`junction.bay.cagebar.${cy}`, 0.17, 0.012, 0.012, mats.rubber, scene, root);
      bar.position = new Vector3(backFace + 0.13, 2.35 + cy, BAY_Z1 - 0.32);
    }
    const bayLight = new PointLight("light.bay", new Vector3(-C.xHalf - 0.35, 2.3, BAY_ZC), scene);
    bayLight.diffuse = new Color3(1.0, 0.88, 0.7);
    bayLight.intensity = 6.2;
    bayLight.range = 6;
    const junctionZone = zones.find((z) => z.name === "junction");
    if (junctionZone) {
      junctionZone.extraLights.push(bayLight);
      junctionZone.troffers.push(cageGlass);
    }
    registry.register("light.bay", bayLight as unknown as AbstractMesh);
    registry.register("junction.baylamp", cageGlass);
    // valve wheel + pressure gauge cluster on the back wall beside the
    // machine — the bay reads as a working service space
    const valve = CreateCylinder(
      "junction.bayvalve",
      { height: 0.03, diameter: 0.16, tessellation: 12 },
      scene,
    );
    valve.material = mats.cabinetRed;
    valve.rotation.z = Math.PI / 2;
    valve.position = new Vector3(backFace + 0.08, 1.5, BAY_Z0 + 0.5);
    registry.register("junction.bayvalve", valve);
    for (let sp = 0; sp < 4; sp++) {
      const spoke = kit.box(`junction.bayvalvespoke.${sp}`, 0.012, 0.14, 0.012, mats.rubber, scene, root);
      spoke.position = new Vector3(backFace + 0.09, 1.5, BAY_Z0 + 0.5);
      spoke.rotation.x = (sp * Math.PI) / 4;
      registry.register(`junction.bayvalvespoke.${sp}`, spoke);
    }
    const bayGauge = CreateCylinder(
      "junction.bay.gauge",
      { height: 0.03, diameter: 0.11, tessellation: 12 },
      scene,
    );
    bayGauge.material = mats.trofferLit;
    bayGauge.rotation.z = Math.PI / 2;
    bayGauge.position = new Vector3(backFace + 0.08, 1.72, BAY_Z0 + 0.5);
    // bay stencil — S-2 stenciled on the back wall in worn paint
    const stencilTex = new DynamicTexture("tex.bayStencil", { width: 256, height: 128 }, scene, true);
    {
      const c = stencilTex.getContext() as unknown as CanvasRenderingContext2D;
      c.clearRect(0, 0, 256, 128);
      c.font = "bold 92px monospace";
      c.fillStyle = "rgba(205,200,185,0.82)";
      c.textAlign = "center";
      c.fillText("S-2", 128, 96);
      stencilTex.update();
    }
    const stencilMat = new StandardMaterial("mat.bayStencil", scene);
    stencilMat.diffuseTexture = stencilTex;
    stencilMat.emissiveTexture = stencilTex;
    stencilMat.emissiveColor = new Color3(0.25, 0.25, 0.23);
    stencilMat.opacityTexture = stencilTex;
    stencilMat.disableLighting = true;
    stencilMat.zOffset = -2;
    const stencilPlane = kit.plane("junction.bay.stencil", 0.7, 0.35, stencilMat, scene);
    stencilPlane.position = new Vector3(backFace + 0.02, 2.0, BAY_Z0 + 0.7);
    stencilPlane.rotation.y = Math.PI / 2;
    stencilPlane.parent = root;
    // floor drain at the bay's low edge — service bays drain
    const bayDrain = kit.box("dress.drain.bay", 0.3, 0.008, 0.3, mats.rubber, scene, root);
    bayDrain.position = new Vector3(-C.xHalf - BAY_DEPTH / 2, 0.005, BAY_ZC);
    // motes drifting in the bay lamp's pool — junction zone index
    moteAnchors.push({ x: -C.xHalf - BAY_DEPTH / 2, z: BAY_Z0 + 0.7, zi: 3 });
    moteAnchors.push({ x: -C.xHalf - BAY_DEPTH / 2, z: BAY_Z0 + 0.7, zi: 3 });
    // the bay's glow spills into the corridor — a crossed-plane shaft in
    // the mouth plus a warm pool on the terrazzo. Both ride the junction
    // zone's shafts[] so kills/dips/blackout douse them with the lamps.
    // Names stay OFF junction.bay. — that prefix merges, and these must
    // stay live meshes the zone can toggle.
    const bayShaft = new TransformNode("junction.bayshaft", scene);
    bayShaft.parent = root;
    bayShaft.position = new Vector3(-C.xHalf + 0.08, 1.45, BAY_ZC);
    registry.register("junction.bayshaft", bayShaft);
    for (const ry of [0, Math.PI / 2]) {
      const p = kit.plane(
        `junction.bayshaft.${ry === 0 ? "z" : "x"}`,
        0.72,
        2.35,
        mats.lightShaft,
        scene,
        bayShaft,
      );
      p.rotation.y = ry;
      p.billboardMode = 0;
    }
    const baySpill = kit.plane("junction.bayspill", 1.5, 2.9, mats.lightShaft, scene, root);
    baySpill.rotation.x = -Math.PI / 2; // flat, face-up on the floor
    baySpill.rotation.z = Math.PI / 2; // long axis across the mouth
    baySpill.position = new Vector3(-C.xHalf + 0.78, 0.015, BAY_ZC);
    registry.register("junction.bayspill", baySpill);
    if (junctionZone) {
      junctionZone.shafts.push(bayShaft);
      junctionZone.shafts.push(baySpill);
    }
  }

  // ─── S-2 lift lobby — a lit alcove cut into the east wall z 48.4–50.6.
  //    The sealed doors recess behind a framed lobby face; a real shaft
  //    throat sits behind them so lift.arrives opens onto depth, not a
  //    flat plane. Shell meshes merge under dress.*; colliders make the
  //    mouth a second real doorway off the corridor. ───────────────────
  {
    const lobW = LOB_Z1 - LOB_Z0;
    const lback = C.xHalf + LOB_DEPTH; // interior back face x=2.35
    const sback = lback + SHAFT_DEPTH; // shaft back plate x=2.85
    // header + steel lintel over the mouth
    const lobHeader = kit.box("dress.lobby.header", 0.12, 0.5, lobW + 0.24, mats.wallPanel, scene, root);
    lobHeader.position = new Vector3(C.xHalf, C.height - 0.25, LOB_ZC);
    const lobLintel = kit.box("dress.lobby.lintel", 0.06, 0.08, lobW + 0.26, mats.steel, scene, root);
    lobLintel.position = new Vector3(C.xHalf - 0.06, 2.48, LOB_ZC);
    colliders.push(
      kit.collider(
        "dress.lobby.headerCol",
        0.14,
        0.52,
        lobW + 0.24,
        new Vector3(C.xHalf, C.height - 0.26, LOB_ZC),
        scene,
        root,
      ),
    );
    // side cheeks — the recess jambs
    for (const [i, cz] of [LOB_Z0, LOB_Z1].entries()) {
      const cheek = kit.box(
        `dress.lobby.cheek.${i}`,
        LOB_DEPTH + 0.06,
        2.5,
        0.12,
        mats.wallPanel,
        scene,
        root,
      );
      cheek.position = new Vector3(C.xHalf + LOB_DEPTH / 2, 1.25, cz);
      colliders.push(
        kit.collider(
          `dress.lobby.cheekCol.${i}`,
          LOB_DEPTH + 0.06,
          2.5,
          0.14,
          new Vector3(C.xHalf + LOB_DEPTH / 2, 1.25, cz),
          scene,
          root,
        ),
      );
    }
    // back wall around a real door opening (1.6 wide × 2.4 tall)
    const doorHW = 0.8;
    const backSpans: [number, number][] = [
      [LOB_Z0, LOB_ZC - doorHW],
      [LOB_ZC + doorHW, LOB_Z1],
    ];
    for (const [i, [b0, b1]] of backSpans.entries()) {
      const slab = kit.box(`dress.lobby.back.${i}`, 0.1, 2.5, b1 - b0, mats.wallPanel, scene, root);
      slab.position = new Vector3(lback + 0.05, 1.25, (b0 + b1) / 2);
      colliders.push(
        kit.collider(
          `dress.lobby.backCol.${i}`,
          0.14,
          2.6,
          b1 - b0,
          new Vector3(lback + 0.06, 1.3, (b0 + b1) / 2),
          scene,
          root,
        ),
      );
    }
    const lobBackH = kit.box("dress.lobby.back.h", 0.1, 0.12, doorHW * 2, mats.wallPanel, scene, root);
    lobBackH.position = new Vector3(lback + 0.05, 2.44, LOB_ZC);
    // recessed lobby ceiling + terrazzo floor continuing into the alcove
    const lobCeil = kit.box(
      "dress.lobby.ceil",
      LOB_DEPTH + 0.14,
      0.55,
      lobW + 0.1,
      mats.ceiling,
      scene,
      root,
    );
    lobCeil.position = new Vector3(C.xHalf + LOB_DEPTH / 2 - 0.02, 2.78, LOB_ZC);
    const lobFloor = kit.box(
      "dress.lobby.floor",
      LOB_DEPTH + 0.05,
      0.05,
      lobW + 0.04,
      mats.terrazzo,
      scene,
      root,
    );
    lobFloor.position = new Vector3(C.xHalf + LOB_DEPTH / 2 - 0.01, -0.025, LOB_ZC);
    colliders.push(
      kit.collider(
        "dress.lobby.floorCol",
        LOB_DEPTH + 0.1,
        0.1,
        lobW + 0.04,
        new Vector3(C.xHalf + LOB_DEPTH / 2 - 0.01, -0.05, LOB_ZC),
        scene,
        root,
      ),
    );
    // steel architrave outlining the mouth on the corridor face
    const lobFtop = kit.box("dress.lobby.frame.top", 0.05, 0.09, lobW + 0.3, mats.steel, scene, root);
    lobFtop.position = new Vector3(C.xHalf - 0.02, 2.55, LOB_ZC);
    for (const [i, fz] of [LOB_Z0 - 0.05, LOB_Z1 + 0.05].entries()) {
      const jamb = kit.box(`dress.lobby.jamb.${i}`, 0.05, 2.55, 0.08, mats.steel, scene, root);
      jamb.position = new Vector3(C.xHalf - 0.02, 1.275, fz);
    }
    // shaft throat behind the door opening — the darkness the leaves part onto
    for (const [i, sz] of [LOB_ZC - doorHW, LOB_ZC + doorHW].entries()) {
      const scheek = kit.box(`lift.shaft.cheek.${i}`, SHAFT_DEPTH, 2.5, 0.1, mats.rubber, scene, root);
      scheek.position = new Vector3(lback + SHAFT_DEPTH / 2, 1.25, sz);
      colliders.push(
        kit.collider(
          `lift.shaft.cheekCol.${i}`,
          SHAFT_DEPTH,
          2.5,
          0.14,
          new Vector3(lback + SHAFT_DEPTH / 2, 1.25, sz),
          scene,
          root,
        ),
      );
    }
    const shaftTop = kit.box("lift.shaft.top", SHAFT_DEPTH, 0.3, doorHW * 2 + 0.1, mats.rubber, scene, root);
    shaftTop.position = new Vector3(lback + SHAFT_DEPTH / 2, 2.62, LOB_ZC);
    const shaftBot = kit.box("lift.shaft.bot", SHAFT_DEPTH, 0.06, doorHW * 2 + 0.1, mats.rubber, scene, root);
    shaftBot.position = new Vector3(lback + SHAFT_DEPTH / 2, 0.03, LOB_ZC);
    colliders.push(
      kit.collider(
        "lift.shaft.floorCol",
        SHAFT_DEPTH + 0.2,
        0.1,
        doorHW * 2 + 0.2,
        new Vector3(lback + SHAFT_DEPTH / 2 - 0.02, -0.02, LOB_ZC),
        scene,
        root,
      ),
    );
    colliders.push(
      kit.collider(
        "lift.shaft.backCol",
        0.14,
        2.5,
        doorHW * 2 + 0.1,
        new Vector3(sback - 0.04, 1.25, LOB_ZC),
        scene,
        root,
      ),
    );
    // a hairline of light leaking from the floor above — the shaft goes on
    const seam = kit.box("lift.shaft.seam", 0.02, 0.03, 1.1, mats.trofferDim, scene, root);
    seam.position = new Vector3(sback - 0.1, 2.44, LOB_ZC);
    // lobby ceiling light — joins the junction zone's kill paths
    const lobLampMat = new StandardMaterial("mat.lobbylamp", scene);
    lobLampMat.diffuseColor = new Color3(0.3, 0.29, 0.26);
    lobLampMat.emissiveColor = new Color3(0.48, 0.42, 0.32);
    const lobLamp = kit.box("dress.lobbylamp", 0.16, 0.05, 0.5, lobLampMat, scene, root);
    lobLamp.position = new Vector3(C.xHalf + LOB_DEPTH / 2, 2.5, LOB_ZC);
    const lobLight = new PointLight(
      "light.lobby",
      new Vector3(C.xHalf + LOB_DEPTH - 0.2, 2.2, LOB_ZC),
      scene,
    );
    lobLight.intensity = 2.6;
    lobLight.range = 5.5;
    lobLight.diffuse = new Color3(1.0, 0.9, 0.74);
    const jz = zones.find((z) => z.name === "junction");
    if (jz) {
      jz.extraLights.push(lobLight);
      jz.troffers.push(lobLamp);
    }
    registry.register("light.lobby", lobLight as unknown as AbstractMesh);
    registry.register("dress.lobbylamp", lobLamp);
    // directory plaque beside the mouth — LIFT S-2 territory marker
    const lobPlaque = kit.box("dress.lobby.plaque", 0.03, 0.14, 0.36, mats.steel, scene, root);
    lobPlaque.position = new Vector3(C.xHalf - 0.035, 1.7, LOB_Z1 + 0.18);
    moteAnchors.push({ x: C.xHalf + LOB_DEPTH / 2, z: LOB_ZC, zi: 3 });
  }

  // ─── staff washroom — a real tiled room behind wall.right.0b/c,
  //    z 16.5–19.95 × depth 2.25. The leaf stands ajar every loop: a
  //    public-room door, not a sealed one. Porcelain interiors get their
  //    own materials (galWall/galEnamel would read office-warm; washrooms
  //    run cold). Wired to the GALLERY zone's kill paths (z≈18.7). ─────
  {
    const washOffset = C.xHalf - 1.8;
    const washBackX = C.xHalf + WASH_DEPTH; // interior back face x=4.3
    // pale lit StandardMaterials blow out under the room's own point
    // light (the records-bank trap) — diffuse stays low; the tile reads
    // pale because the light is pale, not because the albedo is
    const washTile = new StandardMaterial("mat.wash.tile", scene);
    washTile.diffuseColor = new Color3(0.22, 0.24, 0.25);
    washTile.specularColor = new Color3(0.04, 0.045, 0.05);
    washTile.specularPower = 48;
    const washFloor = new StandardMaterial("mat.wash.floor", scene);
    washFloor.diffuseColor = new Color3(0.13, 0.14, 0.145);
    washFloor.specularColor = new Color3(0.05, 0.055, 0.06);
    washFloor.specularPower = 64;
    const washPorcelain = new StandardMaterial("mat.wash.porcelain", scene);
    washPorcelain.diffuseColor = new Color3(0.3, 0.315, 0.32);
    washPorcelain.specularColor = new Color3(0.06, 0.07, 0.07);
    washPorcelain.specularPower = 72;
    const washCabinet = new StandardMaterial("mat.wash.cabinet", scene);
    washCabinet.diffuseColor = new Color3(0.18, 0.195, 0.205);
    washCabinet.specularColor = new Color3(0.035, 0.04, 0.045);
    washCabinet.specularPower = 28;
    const washCounter = new StandardMaterial("mat.wash.counter", scene);
    washCounter.diffuseColor = new Color3(0.24, 0.255, 0.26);
    washCounter.specularColor = new Color3(0.065, 0.07, 0.075);
    washCounter.specularPower = 44;
    const washBasinWell = new PBRMaterial("mat.wash.basinWell", scene);
    washBasinWell.albedoColor = new Color3(0.62, 0.65, 0.66);
    washBasinWell.metallic = 0;
    washBasinWell.roughness = 0.28;
    washBasinWell.environmentIntensity = 0.9;
    washBasinWell.clearCoat.isEnabled = true;
    washBasinWell.clearCoat.intensity = 0.16;
    washBasinWell.clearCoat.roughness = 0.24;
    const washDoorMat = new StandardMaterial("mat.wash.door", scene);
    washDoorMat.diffuseColor = new Color3(0.25, 0.27, 0.25);
    washDoorMat.specularColor = new Color3(0.03, 0.03, 0.03);
    // doorway header + jambs on the corridor face
    const washHeader = kit.box(
      "wash.header",
      0.12,
      C.height - 2.1,
      WASH_Z1 - WASH_Z0 + 0.2,
      mats.wallPanel,
      scene,
      root,
    );
    washHeader.position = new Vector3(C.xHalf, 2.1 + (C.height - 2.1) / 2, WASH_ZC);
    colliders.push(
      kit.collider(
        "wash.headerCol",
        0.14,
        C.height - 2.1,
        WASH_Z1 - WASH_Z0 + 0.2,
        new Vector3(C.xHalf, 2.1 + (C.height - 2.1) / 2, WASH_ZC),
        scene,
        root,
      ),
    );
    for (const [i, jz] of [WASH_Z0, WASH_Z1].entries()) {
      const jamb = kit.box(`wash.jamb.${i}`, 0.05, 2.1, 0.07, mats.steel, scene, root);
      jamb.position = new Vector3(C.xHalf - 0.01, 1.05, jz);
      colliders.push(
        kit.collider(`wash.jambCol.${i}`, 0.14, 2.1, 0.1, new Vector3(C.xHalf, 1.05, jz), scene, root),
      );
    }
    // reveal liners inside the cut wall's raw edges
    for (const [i, rz] of [WASH_Z0 + 0.03, WASH_Z1 - 0.03].entries()) {
      const rev = kit.box(`wash.reveal.${i}`, 0.22, 2.1, 0.05, washTile, scene, root);
      rev.position = new Vector3(C.xHalf + 0.11, 1.05, rz);
    }
    // the leaf — hinged on the north jamb (z=WASH_Z0), standing ajar
    // into the room so the tile + mirror read from the corridor
    const washDoor = new TransformNode("wash.door", scene);
    washDoor.parent = root;
    washDoor.position = new Vector3(C.xHalf, 0, WASH_Z0 + 0.02);
    washDoor.rotation.y = 1.05;
    registry.register("wash.door", washDoor);
    const wleaf = kit.box("wash.door.leaf", 0.045, 2.05, 0.94, washDoorMat, scene, washDoor);
    wleaf.position = new Vector3(0, 1.025, 0.49);
    const wkick = kit.box("wash.door.kick", 0.05, 0.24, 0.9, mats.steel, scene, washDoor);
    wkick.position = new Vector3(0, 0.14, 0.49);
    for (const side of [-1, 1]) {
      const pull = kit.box(`wash.door.pull.${side}`, 0.02, 0.16, 0.06, mats.steel, scene, washDoor);
      pull.position = new Vector3(side * 0.035, 1.0, 0.88);
    }
    kit.collider("wash.door.col", 0.05, 2.05, 0.96, new Vector3(0, 1.02, 0.49), scene, washDoor);
    // WASHROOM plaque on the corridor face above the door
    const washPlaque = kit.plane("wash.plaque", 0.46, 0.14, mats.sign.get("sign.washroom")!, scene);
    washPlaque.parent = root;
    washPlaque.position = new Vector3(C.xHalf - 0.035, 2.28, WASH_ZC);
    washPlaque.rotation.y = Math.PI / 2; // east-wall plane faces the corridor (-x)
    // interior shell — porcelain walls/floor, dropped ceiling at 2.62
    const wfloor = kit.box("wash.floor", WASH_DEPTH + 0.1, 0.06, 3.5, washFloor, scene, root);
    wfloor.position = new Vector3(C.xHalf + WASH_DEPTH / 2 - 0.01, -0.03, 18.25);
    const wceil = kit.box("wash.ceil", WASH_DEPTH + 0.14, 0.08, 3.55, washTile, scene, root);
    wceil.position = new Vector3(C.xHalf + WASH_DEPTH / 2 - 0.02, 2.66, 18.22);
    const wbackMesh = kit.box("wash.wall.back", 0.1, 2.7, 3.5, washTile, scene, root);
    wbackMesh.position = new Vector3(washBackX + 0.05, 1.35, 18.25);
    colliders.push(
      kit.collider(
        "wash.wall.backCol",
        0.14,
        2.7,
        3.55,
        new Vector3(washBackX + 0.06, 1.35, 18.25),
        scene,
        root,
      ),
    );
    for (const [i, wz] of [16.5, 19.95].entries()) {
      const swall = kit.box(`wash.wall.${i}`, WASH_DEPTH + 0.06, 2.7, 0.1, washTile, scene, root);
      swall.position = new Vector3(C.xHalf + WASH_DEPTH / 2, 1.35, wz);
      colliders.push(
        kit.collider(
          `wash.wall.col.${i}`,
          WASH_DEPTH + 0.1,
          2.7,
          0.14,
          new Vector3(C.xHalf + WASH_DEPTH / 2, 1.35, wz),
          scene,
          root,
        ),
      );
    }
    // Cold glazed ceramic faces sit just proud of the structural shell. Use
    // the corridor's chipped-tile atlas at its real 600 × 300 mm module,
    // with narrow grout joints and per-tile firing variation. One mesh per
    // wall keeps the new detail inexpensive.
    const coursePositions: number[] = [];
    const courseUvs: number[] = [];
    const courseColors: number[] = [];
    const courseIndices: number[] = [];
    const floorCoursePositions: number[] = [];
    const floorCourseUvs: number[] = [];
    const floorCourseColors: number[] = [];
    const floorCourseIndices: number[] = [];
    const courseRng = new RngStream("loop.dressing", runSeed, "washroom-wall-courses");
    const courseInset = 1.5 / 2048;
    const grout = 0.007;
    const appendCourseTile = (corners: [Vector3, Vector3, Vector3, Vector3], reverse: boolean): void => {
      const tile = courseRng.int(0, 16);
      const atlasX = tile % 4;
      const atlasY = Math.floor(tile / 4);
      const u0 = atlasX / 4 + courseInset;
      const u1 = (atlasX + 1) / 4 - courseInset;
      const v0 = atlasY / 4 + courseInset;
      const v1 = (atlasY + 1) / 4 - courseInset;
      const tone = courseRng.range(0.95, 1.025);
      const cool = courseRng.range(0.008, 0.02);
      const base = coursePositions.length / 3;
      for (const corner of corners) {
        coursePositions.push(corner.x, corner.y, corner.z);
        courseColors.push(tone - cool, tone, tone + cool, 1);
      }
      courseUvs.push(u0, v0, u1, v0, u0, v1, u1, v1);
      if (reverse) courseIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      else courseIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    };
    const appendFloorCourseTile = (x0: number, x1: number, z0: number, z1: number): void => {
      const tile = courseRng.int(0, 16);
      const atlasX = tile % 4;
      const atlasY = Math.floor(tile / 4);
      const cellU0 = atlasX / 4 + courseInset;
      const cellU1 = (atlasX + 1) / 4 - courseInset;
      const v0 = atlasY / 4 + courseInset;
      const v1 = (atlasY + 1) / 4 - courseInset;
      const fullU = (cellU1 - cellU0) * 0.6;
      const fullV = v1 - v0;
      const u1 = cellU0 + fullU * ((x1 - x0 + grout) / 0.6);
      const tileV1 = v0 + fullV * ((z1 - z0 + grout) / 0.3);
      const tone = courseRng.range(0.52, 0.6);
      const warmth = courseRng.range(-0.012, 0.012);
      const base = floorCoursePositions.length / 3;
      floorCoursePositions.push(x0, 0.003, z0, x1, 0.003, z0, x0, 0.003, z1, x1, 0.003, z1);
      for (let corner = 0; corner < 4; corner++) {
        floorCourseColors.push(tone + warmth, tone, tone - warmth * 0.5, 1);
      }
      floorCourseUvs.push(cellU0, v0, u1, v0, cellU0, tileV1, u1, tileV1);
      // Match the corridor floor's left-handed winding so the tile faces
      // remain visible from above under Babylon's back-face culling.
      floorCourseIndices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    };
    const courseFrontX = C.xHalf + 0.04;
    const courseBackX = washBackX - 0.05;
    const courseRows = 9;
    const courseColumnsBack = Math.ceil((19.95 - 16.5) / 0.6);
    for (let row = 0; row < courseRows; row++) {
      const y0 = row * 0.3 + grout / 2;
      const y1 = Math.min(2.7, (row + 1) * 0.3) - grout / 2;
      for (let col = 0; col < courseColumnsBack; col++) {
        const z0 = 16.5 + col * 0.6 + grout / 2;
        const z1 = Math.min(19.95, 16.5 + (col + 1) * 0.6) - grout / 2;
        if (z1 <= z0) continue;
        appendCourseTile(
          [
            new Vector3(washBackX - 0.004, y0, z0),
            new Vector3(washBackX - 0.004, y0, z1),
            new Vector3(washBackX - 0.004, y1, z0),
            new Vector3(washBackX - 0.004, y1, z1),
          ],
          false,
        );
      }
      for (let col = 0; col < Math.ceil((courseBackX - courseFrontX) / 0.6); col++) {
        const northStart = courseBackX - col * 0.6 - grout / 2;
        const northEnd = Math.max(courseFrontX, courseBackX - (col + 1) * 0.6) + grout / 2;
        if (northStart <= northEnd) continue;
        appendCourseTile(
          [
            new Vector3(northStart, y0, 16.554),
            new Vector3(northEnd, y0, 16.554),
            new Vector3(northStart, y1, 16.554),
            new Vector3(northEnd, y1, 16.554),
          ],
          true,
        );
        const southStart = courseFrontX + col * 0.6 + grout / 2;
        const southEnd = Math.min(courseBackX, courseFrontX + (col + 1) * 0.6) - grout / 2;
        if (southEnd <= southStart) continue;
        appendCourseTile(
          [
            new Vector3(southStart, y0, 19.896),
            new Vector3(southEnd, y0, 19.896),
            new Vector3(southStart, y1, 19.896),
            new Vector3(southEnd, y1, 19.896),
          ],
          true,
        );
      }
    }
    const floorCourseColumns = Math.ceil((courseBackX - courseFrontX) / 0.6);
    const floorCourseRows = Math.ceil((19.95 - 16.5) / 0.3);
    for (let row = 0; row < floorCourseRows; row++) {
      const z0 = 16.5 + row * 0.3 + grout / 2;
      const z1 = Math.min(19.95, 16.5 + (row + 1) * 0.3) - grout / 2;
      for (let col = 0; col < floorCourseColumns; col++) {
        const x0 = courseFrontX + col * 0.6 + grout / 2;
        const x1 = Math.min(courseBackX, courseFrontX + (col + 1) * 0.6) - grout / 2;
        if (x1 > x0 && z1 > z0) appendFloorCourseTile(x0, x1, z0, z1);
      }
    }
    const courseNormals: number[] = [];
    VertexData.ComputeNormals(coursePositions, courseIndices, courseNormals);
    const courses = new Mesh("wash.wall.courses", scene);
    const courseData = new VertexData();
    courseData.positions = coursePositions;
    courseData.indices = courseIndices;
    courseData.normals = courseNormals;
    courseData.uvs = courseUvs;
    courseData.colors = courseColors;
    courseData.applyToMesh(courses, false);
    courses.material = mats.wallCourse;
    courses.useVertexColors = true;
    courses.parent = root;
    const floorCourseNormals: number[] = [];
    VertexData.ComputeNormals(floorCoursePositions, floorCourseIndices, floorCourseNormals);
    const floorCourses = new Mesh("wash.floor.courses", scene);
    const floorCourseData = new VertexData();
    floorCourseData.positions = floorCoursePositions;
    floorCourseData.indices = floorCourseIndices;
    floorCourseData.normals = floorCourseNormals;
    floorCourseData.uvs = floorCourseUvs;
    floorCourseData.colors = floorCourseColors;
    floorCourseData.applyToMesh(floorCourses, false);
    floorCourses.material = mats.wallCourse;
    floorCourses.useVertexColors = true;
    floorCourses.parent = root;

    // The cabinet carries a separate double-basin counter; split door fronts
    // and a recessed toe-kick break up the old monolithic porcelain block.
    const vanity = kit.box("wash.vanity", 0.42, 0.44, 2.1, washCabinet, scene, root);
    vanity.position = new Vector3(washBackX - 0.23, 0.59, 18.35);
    const counterX = washBackX - 0.23;
    const counterX0 = counterX - 0.21;
    const counterX1 = counterX + 0.21;
    const counterZ0 = 17.3;
    const counterZ1 = 19.4;
    const counterTopY = 0.87;
    const counterThickness = 0.05;
    const sinkCuts = [
      { center: 17.8, halfDepth: 0.24 },
      { center: 18.9, halfDepth: 0.24 },
    ];
    const counterParts: kit.BoxPart[] = [];
    for (const [x0, x1] of [
      [counterX0, counterX - 0.16],
      [counterX + 0.16, counterX1],
    ] as const) {
      counterParts.push({
        x: (x0 + x1) / 2,
        y: counterTopY - counterThickness / 2,
        z: 18.35,
        w: x1 - x0,
        h: counterThickness,
        d: 2.1,
      });
    }
    for (let i = 0; i <= sinkCuts.length; i++) {
      const z0 = i === 0 ? counterZ0 : sinkCuts[i - 1]!.center + sinkCuts[i - 1]!.halfDepth;
      const z1 = i === sinkCuts.length ? counterZ1 : sinkCuts[i]!.center - sinkCuts[i]!.halfDepth;
      counterParts.push({
        x: counterX,
        y: counterTopY - counterThickness / 2,
        z: (z0 + z1) / 2,
        w: 0.32,
        h: counterThickness,
        d: z1 - z0,
      });
    }
    kit.boxBatch("wash.counter", counterParts, washCounter, scene, root);
    const toe = kit.box("wash.vanity.toe", 0.08, 0.12, 2.0, mats.rubber, scene, root);
    toe.position = new Vector3(washBackX - 0.43, 0.09, 18.35);
    for (const [i, bz] of [17.8, 18.9].entries()) {
      const door = kit.box(`wash.vanity.door.${i}`, 0.015, 0.38, 1.02, washCabinet, scene, root);
      door.position = new Vector3(washBackX - 0.444, 0.59, bz);
      const pull = CreateCylinder(
        `wash.vanity.pull.${i}`,
        { height: 0.09, diameter: 0.014, tessellation: 12 },
        scene,
      );
      pull.material = mats.steel;
      pull.parent = root;
      pull.position = new Vector3(washBackX - 0.462, 0.59, bz + (i === 0 ? 0.43 : -0.43));
    }
    colliders.push(
      kit.collider(
        "wash.vanity.col",
        0.45,
        0.55,
        2.15,
        new Vector3(washBackX - 0.24, 0.59, 18.35),
        scene,
        root,
      ),
    );
    const basinRimParts: kit.BoxPart[] = [];
    for (const [i, bz] of [17.8, 18.9].entries()) {
      const basin = new Mesh(`wash.basin.${i}`, scene);
      const basinPositions = [
        -0.15, 0.0125, -0.23, -0.15, 0.0125, 0.23, 0.15, 0.0125, 0.23, 0.15, 0.0125, -0.23, -0.095, -0.0195,
        -0.16, -0.095, -0.0195, 0.16, 0.095, -0.0195, 0.16, 0.095, -0.0195, -0.16,
      ];
      const basinIndices = [
        4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
      ];
      const basinNormals: number[] = [];
      VertexData.ComputeNormals(basinPositions, basinIndices, basinNormals);
      const basinData = new VertexData();
      basinData.positions = basinPositions;
      basinData.indices = basinIndices;
      basinData.normals = basinNormals;
      basinData.applyToMesh(basin, false);
      basin.material = washBasinWell;
      washBasinWell.backFaceCulling = false;
      basin.parent = root;
      basin.position = new Vector3(washBackX - 0.24, 0.8775, bz);
      registry.register(`wash.basin.${i}`, basin);
      basinRimParts.push(
        { x: washBackX - 0.24 - 0.16, y: 0.9, z: bz, w: 0.02, h: 0.02, d: 0.5 },
        { x: washBackX - 0.24 + 0.16, y: 0.9, z: bz, w: 0.02, h: 0.02, d: 0.5 },
        { x: washBackX - 0.24, y: 0.9, z: bz - 0.24, w: 0.3, h: 0.02, d: 0.02 },
        { x: washBackX - 0.24, y: 0.9, z: bz + 0.24, w: 0.3, h: 0.02, d: 0.02 },
      );
      const basinDrain = CreateCylinder(
        `wash.basin.drain.${i}`,
        { height: 0.008, diameter: 0.026, tessellation: 16 },
        scene,
      );
      basinDrain.material = mats.steel;
      basinDrain.parent = root;
      basinDrain.position = new Vector3(washBackX - 0.24, 0.86, bz);
      // tap: column + downturned nozzle over the well
      const tap = new TransformNode(`wash.tap.${i}`, scene);
      tap.parent = root;
      tap.position = new Vector3(washBackX - 0.06, 0.9, bz);
      registry.register(`wash.tap.${i}`, tap);
      const col = CreateCylinder(
        `wash.tap.col.${i}`,
        { height: 0.16, diameter: 0.022, tessellation: 16 },
        scene,
      );
      col.material = mats.steel;
      col.parent = tap;
      col.position = new Vector3(0, 0.08, 0);
      const arm = CreateCylinder(
        `wash.tap.arm.${i}`,
        { height: 0.15, diameter: 0.018, tessellation: 16 },
        scene,
      );
      arm.material = mats.steel;
      arm.parent = tap;
      arm.rotation.z = Math.PI / 2;
      arm.position = new Vector3(-0.075, 0.16, 0);
      const noz = CreateCylinder(
        `wash.tap.noz.${i}`,
        { height: 0.04, diameter: 0.018, tessellation: 16 },
        scene,
      );
      noz.material = mats.steel;
      noz.parent = tap;
      noz.position = new Vector3(-0.15, 0.135, 0);
    }
    kit.boxBatch("wash.basin.rims", basinRimParts, washPorcelain, scene, root);
    registry.register("wash.vanity", scene.getMeshByName("wash.vanity")!);
    // the mirror — plane over the vanity facing the door. Its material
    // paints a dim smear of the room (no RTT); wash.mirror repaints it
    // with a figure that shouldn't be there
    const mirrorTex = new DynamicTexture("tex.wash.mirror", { width: 128, height: 160 }, scene, false);
    {
      const mc = mirrorTex.getContext() as unknown as CanvasRenderingContext2D;
      const g = mc.createLinearGradient(0, 0, 0, 160);
      g.addColorStop(0, "#1c2226");
      g.addColorStop(0.55, "#171d21");
      g.addColorStop(1, "#10151a");
      mc.fillStyle = g;
      mc.fillRect(0, 0, 128, 160);
      // soft vertical fluoro smears — the room's strip light bouncing
      for (const sx of [30, 88]) {
        const f = mc.createLinearGradient(sx - 6, 0, sx + 6, 0);
        f.addColorStop(0, "rgba(190,215,220,0)");
        f.addColorStop(0.5, "rgba(190,215,220,0.14)");
        f.addColorStop(1, "rgba(190,215,220,0)");
        mc.fillStyle = f;
        mc.fillRect(sx - 6, 8, 12, 120);
      }
      // pale band of the opposite wall + basin sheen at the bottom edge
      mc.fillStyle = "rgba(150,160,158,0.09)";
      mc.fillRect(0, 96, 128, 10);
      mc.fillStyle = "rgba(200,215,215,0.12)";
      mc.fillRect(14, 140, 100, 7);
    }
    mirrorTex.update();
    const mirrorMat = new StandardMaterial("mat.wash.mirror", scene);
    mirrorMat.diffuseTexture = mirrorTex;
    mirrorMat.emissiveTexture = mirrorTex;
    mirrorMat.emissiveColor = new Color3(0.44, 0.49, 0.52);
    mirrorMat.specularColor = new Color3(0.14, 0.16, 0.17);
    mirrorMat.specularPower = 48;
    mirrorMat.backFaceCulling = false;
    const mirror = kit.plane("wash.mirror", 1.9, 0.95, mirrorMat, scene);
    mirror.parent = root;
    mirror.position = new Vector3(washBackX - 0.015, 1.52, 18.35);
    mirror.rotation.y = Math.PI / 2; // faces -x back across the room
    registry.register("wash.mirror", mirror);
    // Four narrow steel rails mount the glass. The former full-size backing
    // plate sat in front of the mirror plane, hiding its reflection and the
    // mirror anomaly behind a featureless galvanized panel.
    const mirrorFrameX = washBackX - 0.025;
    for (const [i, z] of [17.35, 19.35].entries()) {
      const rail = kit.box(`wash.mirror.frame.side.${i}`, 0.05, 1.04, 0.05, mats.steel, scene, root);
      rail.position = new Vector3(mirrorFrameX, 1.52, z);
    }
    for (const [i, y] of [1.02, 2.02].entries()) {
      const rail = kit.box(`wash.mirror.frame.rail.${i}`, 0.05, 0.05, 2.05, mats.steel, scene, root);
      rail.position = new Vector3(mirrorFrameX, y, 18.35);
    }
    // towel dispenser beside the mirror + waste bin below
    const disp = kit.box("wash.dispenser", 0.14, 0.3, 0.26, washDoorMat, scene, root);
    disp.position = new Vector3(washBackX - 0.09, 1.4, 17.05);
    const displit = kit.box("wash.dispenser.slit", 0.02, 0.03, 0.18, mats.rubber, scene, root);
    displit.position = new Vector3(washBackX - 0.17, 1.31, 17.05);
    registry.register("wash.dispenser", disp);
    registry.register("wash.dispenser.slit", displit);
    const bin = kit.box("wash.bin", 0.26, 0.4, 0.3, mats.steel, scene, root);
    bin.position = new Vector3(washBackX - 0.32, 0.2, 17.0);
    // two stalls on the north wall — partitions + doors with a real
    // under-gap; the doors are pivots so stall.occupied can shut one
    const stallMat = new StandardMaterial("mat.wash.stall", scene);
    stallMat.diffuseColor = new Color3(0.095, 0.11, 0.105);
    stallMat.specularColor = new Color3(0.02, 0.02, 0.02);
    // stalls x2.05→3.5, two of them split at x2.77, fronts at z17.15;
    // doors pivot on their west jambs and swing INTO the stalls (restroom
    // in-swing) — ajar leaves sit folded inside, not into the floor space
    for (const [i, px] of [2.77, 3.5].entries()) {
      const part = kit.box(`wash.stall.part.${i}`, 0.04, 1.85, 0.62, stallMat, scene, root);
      part.position = new Vector3(px + washOffset, 0.925, 16.83);
      colliders.push(
        kit.collider(
          `wash.stall.partCol.${i}`,
          0.06,
          1.9,
          0.66,
          new Vector3(px + washOffset, 0.95, 16.83),
          scene,
          root,
        ),
      );
      const post = kit.box(`wash.stall.post.${i}`, 0.05, 1.85, 0.05, mats.steel, scene, root);
      post.position = new Vector3(px + washOffset, 0.925, 17.15);
    }
    for (const [i, hx] of [2.15, 2.87].entries()) {
      const sdoor = new TransformNode(`wash.stall.door.${i}`, scene);
      sdoor.parent = root;
      sdoor.position = new Vector3(hx + washOffset, 0, 17.13);
      sdoor.rotation.y = i === 0 ? -0.55 : -1.3; // both ajar, differently
      registry.register(`wash.stall.door.${i}`, sdoor);
      const sdl = kit.box(`wash.stall.leaf.${i}`, 0.62, 1.6, 0.03, stallMat, scene, sdoor);
      sdl.position = new Vector3(0.31, 0.95, 0); // leaf spans the front along +x
      kit.collider(`wash.stall.leafCol.${i}`, 0.66, 1.65, 0.05, new Vector3(0.31, 0.95, 0), scene, sdoor);
      const knob = kit.box(`wash.stall.knob.${i}`, 0.03, 0.05, 0.05, mats.steel, scene, sdoor);
      knob.position = new Vector3(0.56, 1.0, 0.03);
    }
    // The stalls have working-looking hardware and wall-hung flush fixtures.
    const seatPolymer = new StandardMaterial("mat.wash.toilet.seat", scene);
    seatPolymer.diffuseColor = new Color3(0.53, 0.54, 0.5);
    seatPolymer.specularColor = new Color3(0.09, 0.09, 0.08);
    const bowlInterior = new StandardMaterial("mat.wash.toilet.well", scene);
    bowlInterior.diffuseColor = new Color3(0.16, 0.21, 0.22);
    bowlInterior.specularColor = new Color3(0.2, 0.22, 0.22);
    const stallHardware: kit.BoxPart[] = [];
    for (const [i, cx] of [2.46 + washOffset, 3.18 + washOffset].entries()) {
      const id = `wash.stall.fixture.${i}`;
      const bowl = CreateSphere(`${id}.bowl`, { diameter: 1, segments: 18 }, scene);
      bowl.material = washPorcelain;
      bowl.parent = root;
      bowl.position.set(cx, 0.304, 16.82);
      bowl.scaling.set(0.335, 0.24, 0.42);
      const seat = CreateTorus(`${id}.seat`, { diameter: 0.278, thickness: 0.052, tessellation: 28 }, scene);
      seat.material = seatPolymer;
      seat.parent = root;
      seat.scaling.z = 1.29;
      seat.position.set(cx, 0.444, 16.82);
      const well = CreateCylinder(`${id}.well`, { diameter: 0.219, height: 0.012, tessellation: 24 }, scene);
      well.parent = root;
      well.material = bowlInterior;
      well.position.set(cx, 0.43, 16.82);
      well.scaling.z = 1.29;
      const foot = kit.roundedBox(`${id}.foot`, 0.225, 0.23, 0.34, washPorcelain, scene, root, 4);
      foot.position.set(cx, 0.12, 16.75);
      const flushPipe = CreateCylinder(
        `${id}.flushPipe`,
        { diameter: 0.036, height: 0.43, tessellation: 12 },
        scene,
      );
      flushPipe.parent = root;
      flushPipe.material = mats.steel;
      flushPipe.position.set(cx, 0.685, 16.611);
      stallHardware.push(
        { x: cx, y: 0.922, z: 16.593, w: 0.15, h: 0.092, d: 0.043 },
        { x: cx, y: 0.924, z: 16.621, w: 0.058, h: 0.044, d: 0.017 },
      );
      const holder = kit.roundedBox(`${id}.rollHolder`, 0.077, 0.13, 0.155, mats.steel, scene, root, 4);
      holder.position.set(cx + 0.252, 0.724, 16.98);
      const roll = CreateCylinder(`${id}.roll`, { diameter: 0.103, height: 0.1, tessellation: 20 }, scene);
      roll.parent = root;
      roll.material = washPorcelain;
      roll.position.set(cx + 0.203, 0.69, 16.983);
      roll.rotation.x = Math.PI / 2;

      const door = registry.get(`wash.stall.door.${i}`);
      for (const y of [0.37, 1.49]) {
        const hinge = CreateCylinder(
          `${id}.hinge.${y}`,
          { diameter: 0.035, height: 0.126, tessellation: 12 },
          scene,
        );
        hinge.material = mats.steel;
        hinge.parent = door;
        hinge.position.set(0.027, y, 0.017);
      }
      kit
        .roundedBox(`${id}.latchHousing`, 0.092, 0.072, 0.025, mats.steel, scene, door, 3)
        .position.set(0.539, 1.06, 0.019);
      kit
        .box(`${id}.latchIndicator`, 0.045, 0.014, 0.004, mats.rubber, scene, door)
        .position.set(0.539, 1.071, 0.033);
      kit.box(`${id}.coatHook`, 0.042, 0.05, 0.037, mats.steel, scene, door).position.set(0.39, 1.59, -0.029);
    }
    kit.boxBatch("wash.stall.flushHardware", stallHardware, mats.steel, scene, root);

    // hand dryer on the north wall past the stalls
    const dryer = kit.box("wash.dryer", 0.16, 0.3, 0.24, washPorcelain, scene, root);
    dryer.position = new Vector3(3.7 + washOffset, 1.15, 16.56);
    registry.register("wash.dryer", dryer);
    colliders.push(
      kit.collider("wash.dryer.col", 0.2, 0.34, 0.28, new Vector3(3.7 + washOffset, 1.15, 16.6), scene, root),
    );
    const dryNoz = kit.box("wash.dryer.noz", 0.12, 0.04, 0.1, mats.steel, scene, root);
    dryNoz.position = new Vector3(3.7 + washOffset, 0.99, 16.62);
    const dryLed = kit.box("wash.dryer.led", 0.03, 0.03, 0.03, mats.trofferDim, scene, root);
    dryLed.position = new Vector3(3.7 + washOffset, 1.28, 16.68);
    registry.register("wash.dryer.led", dryLed);
    const drainX = 3.0 + washOffset;
    const drainZ = 18.6;
    kit
      .roundedBox("wash.drain", 0.15, 0.008, 0.15, mats.rubber, scene, root, 3)
      .position.set(drainX, 0.013, drainZ);
    kit.boxBatch(
      "wash.drain.grate",
      Array.from({ length: 7 }, (_, i) => ({
        x: drainX - 0.054 + i * 0.018,
        y: 0.018,
        z: drainZ,
        w: 0.009,
        h: 0.004,
        d: 0.125,
      })),
      mats.steel,
      scene,
      root,
    );
    for (const z of [17.8, 18.9]) {
      kit
        .roundedBox(`wash.soap.${z}`, 0.082, 0.19, 0.107, seatPolymer, scene, root, 5)
        .position.set(washBackX - 0.06, 1.13, z - 0.3);
      kit
        .box(`wash.soap.nozzle.${z}`, 0.064, 0.027, 0.033, mats.rubber, scene, root)
        .position.set(washBackX - 0.1, 1.037, z - 0.3);
    }
    const wet = kit.plane("wash.wet", 0.9, 0.7, mats.puddle, scene);
    wet.parent = root;
    wet.rotation.x = Math.PI / 2;
    wet.position = new Vector3(3.6 + washOffset, 0.006, 18.3);
    colliders.push(
      kit.collider(
        "wash.floorCol",
        WASH_DEPTH + 0.1,
        0.1,
        3.5,
        new Vector3(C.xHalf + WASH_DEPTH / 2 - 0.01, -0.05, 18.25),
        scene,
        root,
      ),
    );
    // the strip light — cold fluoro on a porcelain room reads harsh
    const washLampMat = new StandardMaterial("mat.wash.lamp", scene);
    washLampMat.diffuseColor = new Color3(0.5, 0.55, 0.58);
    washLampMat.emissiveColor = new Color3(0.62, 0.72, 0.78);
    const wlamp = kit.box("wash.lamp", 0.16, 0.05, 1.1, washLampMat, scene, root);
    wlamp.position = new Vector3(3.15 + washOffset, 2.6, 18.25);
    registry.register("wash.lamp", wlamp);
    const wlight = new PointLight("light.wash", new Vector3(3.7 + washOffset, 2.35, 18.35), scene);
    wlight.diffuse = new Color3(0.86, 0.95, 1.0);
    // Keep the mirror and glazed basins from catching a tiny point source as
    // a large white disk. The ceiling strip supplies the visible fixture;
    // this nearby source is broad room fill with a restrained specular lobe.
    wlight.specular = new Color3(0.08, 0.09, 0.1);
    wlight.intensity = 3.8;
    wlight.range = 5.0;
    registry.register("light.wash", wlight as unknown as AbstractMesh);
    const gz = zones.find((z) => z.name === "gallery");
    if (gz) {
      gz.extraLights.push(wlight);
      gz.troffers.push(wlamp);
    }
    moteAnchors.push({ x: 3.1 + washOffset, z: 18.3, zi: 1 });
  }

  // ─── dust motes hanging in the light shafts ───────────────────────
  // one PointsCloudSystem for the whole corridor — a single draw call.
  // groupID carries the zone index so a killed or browned-out zone's
  // motes dim with its lamps; reduced motion stills the drift.
  const motePcs = new PointsCloudSystem("motes", 1.4, scene);
  for (const a of moteAnchors) {
    for (let i = 0; i < 4; i++) {
      motePcs.addPoints(1, (p: CloudPoint) => {
        const rr = 0.06 + dressRng.draw() * 0.4;
        const th = dressRng.draw() * Math.PI * 2;
        p.position.set(
          a.x + Math.cos(th) * rr,
          0.45 + dressRng.draw() * 2.15,
          a.z + Math.sin(th) * rr * 0.55,
        );
        p.groupId = a.zi;
        const w = 0.06 + dressRng.draw() * 0.06;
        p.color = new Color4(w, w * 0.93, w * 0.74, 0.12);
      });
    }
  }
  const moteBases: number[] = [];
  void motePcs.buildMeshAsync().then(() => {
    const mm = motePcs.mesh?.material;
    if (mm instanceof StandardMaterial) {
      mm.emissiveColor = new Color3(0.035, 0.033, 0.03);
      mm.alphaMode = Constants.ALPHA_COMBINE;
    }
    for (const p of motePcs.particles) {
      moteBases.push(p.position.x, p.position.y, p.position.z);
    }
  });
  const moteAmp = opts.reducedMotion === true ? 0 : 1;
  let motesT = 0;
  scene.onBeforeRenderObservable.add(() => {
    motesT += scene.getEngine().getDeltaTime() / 1000;
  });
  motePcs.updateParticle = (p) => {
    const zone = zones[p.groupId];
    const lit = zone ? Math.min(1, zone.point.intensity / BASE_ZONE_FILL) : 0;
    const w = (0.05 + (p.idx % 5) * 0.01) * lit;
    p.color?.set(w, w * 0.93, w * 0.74, 0.12);
    const bi = p.idx * 3;
    if (moteAmp === 0 || moteBases[bi] === undefined) return p;
    p.position.x = moteBases[bi]! + Math.sin(motesT * 0.31 + p.idx * 1.93) * 0.055;
    p.position.y = moteBases[bi + 1]! + Math.sin(motesT * 0.16 + p.idx * 0.71) * 0.1;
    p.position.z = moteBases[bi + 2]! + Math.cos(motesT * 0.24 + p.idx * 2.31) * 0.055;
    return p;
  };

  const hemi = new HemisphericLight("light.hemi", new Vector3(0, 1, 0), scene);
  hemi.diffuse = new Color3(0.66, 0.66, 0.7);
  hemi.groundColor = new Color3(0.44, 0.42, 0.39);
  hemi.intensity = 0.3;

  // warm airlock pool lights
  for (const side of ["north", "south"] as const) {
    const az = side === "north" ? -2.5 : 57.5;
    const p = new PointLight(`light.airlock.${side}`, new Vector3(0, C.height - 0.3, az), scene);
    p.diffuse = new Color3(1.0, 0.82, 0.6);
    p.intensity = 5.5;
    p.range = 9;
    registry.register(`light.airlock.${side}`, p as unknown as AbstractMesh);
  }

  // ─── fake baked AO: base-of-wall occlusion strips ────────────────
  // (the terrazzo's own specular already pools under the fixtures —
  // explicit glow decals only double it)
  // the corridor grounds itself instead of walls meeting floor at a
  // razor edge
  for (const sx of [-1, 1]) {
    // the west strip splits around the bay mouth so no wash floats
    // across the opening at floor level
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            [WASH_Z1, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      const strip = kit.plane(`dress.ao.${sx}${i ? ".s" : ""}`, s1 - s0, 0.55, mats.aoStrip, scene, root);
      strip.position = new Vector3(sx * (C.xHalf - 0.065), 0.28, (s0 + s1) / 2);
      strip.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
    });
  }

  // dark terrazzo border band along each wall base — station-floor
  // framing, and it grounds the AO strips
  for (const sx of [-1, 1]) {
    const border = kit.plane(`dress.fborder.${sx}`, 0.14, 55, mats.fborder, scene, root);
    border.position = new Vector3(sx * (C.xHalf - 0.13), 0.009, 27.5);
    border.rotation.x = -Math.PI / 2;
  }
  // Narrow filled control joints across the terrazzo. A floor joint is a
  // flush sealant line, not a raised rubber bar across the walking lane.
  const floorJointMat = new StandardMaterial("mat.floorJoint", scene);
  floorJointMat.diffuseColor = new Color3(0.26, 0.25, 0.23);
  floorJointMat.specularColor = new Color3(0.025, 0.025, 0.025);
  floorJointMat.specularPower = 64;
  for (let i = 0; i < 7; i++) {
    const fz = 4.6 + i * 7.4;
    const seam = kit.box(`dress.floorseam.${fz.toFixed(1)}`, 3.4, 0.001, 0.004, floorJointMat, scene, root);
    seam.position = new Vector3(0, 0.0005, fz);
  }
  // Keep the center walk lane free of a continuous grime decal. A uniform
  // strip read as a black runner; localized gum and heel scuffs are placed
  // with the other patina details further down.

  // ─── zone dressing ───────────────────────────────────────────────
  // Records wall: cabinet fronts on left z 12–32
  // pale panel reads as enamelled steel; true steel rendered the
  // eighteen-metre bank as a near-black void in this light
  // bank is split around the archives doorway (z 21.3–22.9) — a real
  // glazed door recesses there; `records.cabinets` stays the registered
  // name as a parent node so cabinet.* / records.* / figure.records
  // anomalies keep addressing the whole bank
  const recordsFinish = mats.servicePanel.clone("mat.records.cabinet.finish");
  // Powder-coated archive steel needs a fine rolled grain at this viewing
  // distance. The former flat tint made the whole 18 m bank read as a single
  // untextured grey wall. A private texture transform keeps the small-scale
  // brushing appropriate to drawer faces without changing other steelwork.
  const recordsGrain = tex.steel.clone();
  recordsGrain.name = "tex.records.cabinet.grain";
  recordsGrain.uScale = 5;
  recordsGrain.vScale = 3;
  recordsFinish.albedoTexture = recordsGrain;
  recordsFinish.albedoColor = new Color3(0.76, 0.78, 0.77);
  recordsFinish.roughness = 0.74;
  recordsFinish.environmentIntensity = 0.85;
  const cabNode = new TransformNode("records.cabinets", scene);
  cabNode.parent = root;
  registry.register("records.cabinets", cabNode);
  const archiveRuns: [number, number][] = [
    [13.0, 21.3],
    [22.9, 31.0],
  ];
  const drawerTone = new RngStream("loop.dressing", runSeed, "records-drawer-finish");
  const cabinetCases: kit.BoxPart[] = [];
  for (const [z0, z1] of archiveRuns) {
    const bays = Math.ceil((z1 - z0) / 1.05);
    const bayWidth = (z1 - z0) / bays;
    for (let bay = 0; bay < bays; bay++) {
      const z = z0 + (bay + 0.5) * bayWidth;
      const tone = drawerTone.range(0.97, 1.025);
      cabinetCases.push({
        x: -C.xHalf + 0.16,
        y: 1.15,
        z,
        w: 0.18,
        h: 2.1,
        // A narrow installation gap and independent side skins leave a real
        // reveal between each cabinet shell instead of one continuous slab.
        d: bayWidth - 0.018,
        tint: [tone * 1.01, tone, tone * 0.99],
      });
    }
  }
  kit.boxBatch("records.cabinets.cases", cabinetCases, recordsFinish, scene, cabNode);
  groundContact("records.cabinets.a.contact", -C.xHalf + 0.3, 17.15, 0.52, 8.25, cabNode);
  groundContact("records.cabinets.b.contact", -C.xHalf + 0.3, 26.95, 0.52, 8.05, cabNode);
  // Modular filing drawers turn the long backing carcasses into storage
  // furniture. Powder-coated fronts sit flush to the anomaly's established
  // face plane; narrow dark reveals separate each drawer and cabinet bay.
  const cabSeamMat = new StandardMaterial("mat.cabinetSeam", scene);
  cabSeamMat.diffuseColor = new Color3(0.27, 0.28, 0.27);
  cabSeamMat.specularColor = new Color3(0.025, 0.025, 0.022);
  const cabFaceX = -C.xHalf + 0.25;
  const cabRevealParts: kit.BoxPart[] = [];
  const cabRecessParts: kit.BoxPart[] = [];
  const cabDrawerParts: kit.BoxPart[] = [];
  const cabPullParts: kit.BoxPart[] = [];
  const cabLabelParts: kit.BoxPart[] = [];
  const cabLabelPrintParts: kit.BoxPart[] = [];
  const cardMat = new StandardMaterial("mat.cardlabel", scene);
  cardMat.diffuseColor = new Color3(0.58, 0.56, 0.5);
  cardMat.specularColor = new Color3(0.03, 0.03, 0.028);
  const cabRows = [0.34, 0.84, 1.34, 1.84] as const;
  for (const [z0, z1] of archiveRuns) {
    const bays = Math.ceil((z1 - z0) / 1.05);
    const bayWidth = (z1 - z0) / bays;
    for (let bay = 0; bay < bays; bay++) {
      const bayStart = z0 + bay * bayWidth;
      const bayEnd = bayStart + bayWidth;
      const bayCenter = (bayStart + bayEnd) / 2;
      const bayTint = drawerTone.range(0.96, 1.035);
      cabRevealParts.push({
        x: cabFaceX + 0.009,
        y: 1.15,
        z: bayStart,
        w: 0.006,
        h: 2.02,
        d: 0.012,
      });
      for (const [row, y] of cabRows.entries()) {
        // A dark, shallow pocket behind each drawer makes the gaps read as
        // folded sheet-metal returns rather than black graphic outlines.
        cabRecessParts.push({
          x: cabFaceX + 0.006,
          y,
          z: bayCenter,
          w: 0.01,
          h: 0.45,
          d: bayWidth - 0.018,
        });
        cabDrawerParts.push({
          x: cabFaceX + 0.021,
          y,
          z: bayCenter,
          w: 0.018,
          h: 0.455,
          d: bayWidth - 0.028,
          tint: [bayTint * 1.01, bayTint, bayTint * 0.99],
        });
        cabRevealParts.push({
          x: cabFaceX + 0.009,
          y: y + 0.25,
          z: bayCenter,
          w: 0.006,
          h: 0.009,
          d: bayWidth - 0.014,
        });
        cabPullParts.push({
          x: cabFaceX + 0.025,
          y: y - 0.105,
          z: bayCenter + bayWidth * 0.2,
          w: 0.038,
          h: 0.028,
          d: 0.23,
        });
        cabLabelParts.push({
          // Raised clear of the powder-coated drawer face: paper index cards
          // sit in their own proud metal pockets rather than disappearing
          // behind the new inset front plate.
          x: cabFaceX + 0.043,
          y: y + 0.12,
          z: bayCenter - bayWidth * 0.22,
          w: 0.018,
          h: 0.064,
          d: 0.15,
        });
        // Fine printed index rules keep each card legible as paper labels
        // without turning the storage wall into a second signage feature.
        for (const [line, length] of [
          [0.105, 0.105],
          [0.119, 0.078],
          [0.133, 0.094],
        ] as const) {
          cabLabelPrintParts.push({
            x: cabFaceX + 0.055,
            y: y + line,
            z: bayCenter - bayWidth * 0.22,
            w: 0.004,
            h: 0.002,
            d: length,
          });
        }
        // A shallow index line on alternating drawer rows prevents every
        // face from reading as the same blank stamped rectangle.
        if (row === 0 || row === 2) {
          cabRevealParts.push({
            x: cabFaceX + 0.009,
            y: y + 0.19,
            z: bayCenter,
            w: 0.006,
            h: 0.004,
            d: bayWidth * 0.72,
          });
        }
      }
    }
  }
  kit.boxBatch("dress.cabinet.recesses", cabRecessParts, cabSeamMat, scene, cabNode);
  kit.boxBatch("dress.cabinet.reveals", cabRevealParts, cabSeamMat, scene, cabNode);
  kit.boxBatch("dress.cabinet.drawers", cabDrawerParts, recordsFinish, scene, cabNode);
  kit.boxBatch("dress.cabinet.pulls", cabPullParts, mats.steel, scene, cabNode);
  kit.boxBatch("dress.cabinet.labels", cabLabelParts, cardMat, scene, cabNode);
  kit.boxBatch("dress.cabinet.label-print", cabLabelPrintParts, cabSeamMat, scene, cabNode);
  // Small enamel inventory plaques identify each cabinet run. A continuous
  // black sign band over the whole bank looked like a graphic header rather
  // than labels attached to real storage furniture.
  for (const [fc, label] of [
    [17.15, "ARCHIVES · BAY A"],
    [26.95, "ARCHIVES · BAY B"],
  ] as const) {
    const plaqueFrame = kit.box(`dress.cabfascia.frame.${fc}`, 0.026, 0.19, 1.25, mats.steel, scene, root);
    plaqueFrame.position = new Vector3(cabFaceX + 0.018, 2.08, fc);
    plaqueFrame.parent = cabNode;
    const plaqueMat = new StandardMaterial(`mat.cabfascia.${fc}`, scene);
    plaqueMat.diffuseTexture = makeFasciaBand(scene, label);
    plaqueMat.specularColor = new Color3(0.12, 0.12, 0.11);
    plaqueMat.emissiveColor = new Color3(0.32, 0.31, 0.29);
    plaqueMat.backFaceCulling = false;
    const fascia = kit.plane(`dress.cabfascia.${fc}`, 1.18, 0.14, plaqueMat, scene, root);
    fascia.position = new Vector3(cabFaceX + 0.034, 2.08, fc);
    fascia.rotation.y = -Math.PI / 2;
    fascia.parent = cabNode;
  }
  colliders.push(
    kit.collider("records.col.a", 0.3, 2.2, 8.3, new Vector3(-C.xHalf + 0.18, 1.1, 17.15), scene, root),
    kit.collider("records.col.b", 0.3, 2.2, 8.1, new Vector3(-C.xHalf + 0.18, 1.1, 26.95), scene, root),
  );

  // ─── archives door + stacks room — the ARCHIVES fascia's promise ────
  // A glazed staff door recessed into the bank face (z 21.4–22.8 gap in
  // wall.left.1a/b + the bank split); behind it a real stacks room runs
  // west to x -4.4 — shelf run, archive boxes, a desk with a gooseneck
  // lamp. Sealed leaf by default; archives.open / archives.staffed work
  // it. The leaf's collider is parented to it so it swings with the leaf.
  {
    const DOOR_Z = 22.1;
    // header rail over the leaf; side jambs are built below with the
    // colliders — no solid frame box or the doorway is a steel slab
    const aframe = kit.box("archives.door.frame", 0.16, 0.12, 1.4, mats.steel, scene, root);
    aframe.position = new Vector3(-C.xHalf + 0.08, 2.06, DOOR_Z);
    registry.register("archives.door.frame", aframe);
    // no rubber slit insert — the room behind is real geometry; the
    // leaf + glazed pane alone close the gap when sealed
    // glazed leaf — steel frame slab + wired pane, like the gallery door
    const aleaf = kit.box("archives.door.leaf", 0.06, 2.02, 1.06, mats.door, scene, root);
    aleaf.position = new Vector3(-C.xHalf + 0.15, 1.01, DOOR_Z);
    registry.register("archives.door.leaf", aleaf);
    const apane = kit.plane("archives.door.pane", 0.5, 0.62, doorGlassMaterial(scene), scene);
    apane.parent = aleaf;
    apane.position = new Vector3(-0.032, 0.52, 0);
    apane.rotation.y = -Math.PI / 2;
    const apull = kit.box("archives.door.pull", 0.045, 0.34, 0.04, mats.steel, scene);
    apull.parent = aleaf;
    apull.position = new Vector3(-0.055, -0.02, 0.38);
    const aPlaque = kit.plane("archives.door.plaque", 0.3, 0.1, paperMaterial(scene), scene);
    aPlaque.parent = aleaf;
    aPlaque.position = new Vector3(-0.033, 0.28, 0);
    aPlaque.rotation.y = -Math.PI / 2;
    // leaf collider rides the leaf's swing
    kit.collider("archives.door.col", 0.08, 2.02, 1.06, new Vector3(0, 0, 0), scene, aleaf);
    // interior shell — concrete like the service spaces, always real
    const roomX0 = -C.xHalf; // -1.8 wall face
    const roomX1 = roomX0 - 2.55; // back face -4.35
    const roomZ0 = 21.42;
    const roomZ1 = 22.78;
    const roomC = { x: (roomX0 + roomX1) / 2, z: (roomZ0 + roomZ1) / 2 };
    const afloor = kit.box(
      "dress.archives.floor",
      roomX0 - roomX1 + 0.2,
      0.06,
      roomZ1 - roomZ0 + 0.24,
      mats.concrete,
      scene,
      root,
    );
    afloor.position = new Vector3(roomC.x, -0.02, roomC.z);
    const aceil = kit.box(
      "dress.archives.ceil",
      roomX0 - roomX1 + 0.2,
      0.08,
      roomZ1 - roomZ0 + 0.24,
      mats.concrete,
      scene,
      root,
    );
    aceil.position = new Vector3(roomC.x, 2.42, roomC.z);
    for (const [rz, tag] of [
      [roomZ0, "n"],
      [roomZ1, "s"],
    ] as const) {
      const rwall = kit.box(
        `dress.archives.wall.${tag}`,
        roomX0 - roomX1 + 0.2,
        2.5,
        0.1,
        mats.concrete,
        scene,
        root,
      );
      rwall.position = new Vector3(roomC.x, 1.22, rz);
      colliders.push(
        kit.collider(
          `archives.wallCol.${tag}`,
          roomX0 - roomX1 + 0.2,
          2.5,
          0.1,
          rwall.position.clone(),
          scene,
          root,
        ),
      );
    }
    const rback = kit.box("dress.archives.back", 0.1, 2.5, roomZ1 - roomZ0 + 0.2, mats.concrete, scene, root);
    rback.position = new Vector3(roomX1 - 0.02, 1.22, roomC.z);
    colliders.push(
      kit.collider(
        "archives.backCol",
        0.12,
        2.5,
        roomZ1 - roomZ0 + 0.24,
        rback.position.clone(),
        scene,
        root,
      ),
    );
    // shelf run along the south wall — two bays of archive shelving with
    // box stacks; a desk + gooseneck lamp against the back
    for (const sz of [roomZ1 - 0.22, roomZ0 + 0.22]) {
      const shelf = kit.box(`dress.archives.shelf.${sz}`, 1.9, 1.9, 0.34, mats.steel, scene, root);
      shelf.position = new Vector3(roomX0 - 1.15, 0.95, sz);
      colliders.push(
        kit.collider(`archives.shelfCol.${sz}`, 1.9, 1.95, 0.36, shelf.position.clone(), scene, root),
      );
      for (const sy of [0.35, 0.95, 1.55]) {
        const sboard = kit.box(`dress.archives.shelfB.${sz}.${sy}`, 1.84, 0.05, 0.3, cardMat, scene, root);
        sboard.position = new Vector3(roomX0 - 1.15, sy, sz);
      }
      for (let bi = 0; bi < 4; bi++) {
        const box = kit.box(
          `dress.archives.box.${sz}.${bi}`,
          0.3,
          0.26 + (bi % 2) * 0.08,
          0.24,
          bi % 2 ? cardMat : mats.wallPanel,
          scene,
          root,
        );
        box.position = new Vector3(roomX0 - 0.55 - bi * 0.42, 0.13 + (bi % 3) * 0.6, sz);
      }
    }
    const desk = kit.box("dress.archives.desk", 0.7, 0.74, 0.5, mats.rubber, scene, root);
    desk.position = new Vector3(roomX1 + 0.5, 0.37, roomZ0 + 0.32);
    colliders.push(kit.collider("archives.deskCol", 0.7, 0.78, 0.5, desk.position.clone(), scene, root));
    const lampArm = kit.box("dress.archives.lampArm", 0.05, 0.3, 0.05, mats.steel, scene, root);
    lampArm.position = new Vector3(roomX1 + 0.42, 0.95, roomZ0 + 0.26);
    const lampHeadMat = new StandardMaterial("mat.archives.lampHead", scene);
    lampHeadMat.diffuseColor = new Color3(0.1, 0.09, 0.07);
    lampHeadMat.emissiveColor = new Color3(0.16, 0.11, 0.05);
    lampHeadMat.specularColor = new Color3(0.02, 0.02, 0.02);
    const lampHead = kit.box("dress.archives.lampHead", 0.16, 0.07, 0.1, lampHeadMat, scene, root);
    lampHead.position = new Vector3(roomX1 + 0.48, 1.08, roomZ0 + 0.3);
    // faint warm wash on the back wall — the lit-room read the doorway
    // needs even in baseline (a lamp left burning inside); unlit mat so
    // it survives zone kills looking like real spill, not a light bug
    const awash = new StandardMaterial("mat.archives.wash", scene);
    awash.diffuseColor = new Color3(0.32, 0.24, 0.13);
    awash.emissiveColor = new Color3(0.2, 0.14, 0.06);
    awash.specularColor = new Color3(0, 0, 0);
    const awashP = kit.plane("dress.archives.wash", roomZ1 - roomZ0 - 0.1, 1.9, awash, scene, root);
    awashP.position = new Vector3(roomX1 + 0.045, 1.15, roomC.z);
    awashP.rotation.y = Math.PI / 2;
    // lit floor pad just inside the mouth — through the door gap the
    // room reads as a lit interior instead of a painted back wall
    const apadMat = new StandardMaterial("mat.archives.pad", scene);
    apadMat.diffuseColor = new Color3(0.4, 0.3, 0.16);
    apadMat.emissiveColor = new Color3(0.24, 0.17, 0.07);
    apadMat.specularColor = new Color3(0, 0, 0);
    const apad = kit.plane("dress.archives.pad", 1.5, roomZ1 - roomZ0 - 0.08, apadMat, scene, root);
    apad.position = new Vector3(roomX0 - 0.85, 0.015, roomC.z);
    apad.rotation.x = -Math.PI / 2;
    apad.rotation.z = Math.PI / 2;
    // doorway jamb colliders — the gap's edges so the mouth is real
    for (const [jz, tag] of [
      [21.4, "n"],
      [22.8, "s"],
    ] as const) {
      const jamb = kit.box(`dress.archives.jamb.${tag}`, 0.2, 2.1, 0.14, mats.steel, scene, root);
      jamb.position = new Vector3(-C.xHalf + 0.08, 1.05, jz);
      colliders.push(
        kit.collider(`archives.jambCol.${tag}`, 0.22, 2.1, 0.14, jamb.position.clone(), scene, root),
      );
    }
  }

  // ─── staff room — a locker room behind the east clinic stretch ────
  // Glazed STAFF door at z 39.2–40.6 cut into wall.right.2a/b; behind
  // it a real room runs east to x 4.15 — locker bank, bench, hooks,
  // caged lamp. Sealed leaf by default; staffroom.* anomalies work it.
  // Leaf collider is parented to the leaf so it swings with the door.
  {
    const SRD_Z = (SR_Z0 + SR_Z1) / 2; // 39.9 — door centre
    const SR_LEAF_X = C.xHalf - 0.15;
    const srframe = kit.box("staffroom.door.frame", 0.16, 0.12, SR_Z1 - SR_Z0, mats.steel, scene, root);
    srframe.position = new Vector3(C.xHalf - 0.08, 2.06, SRD_Z);
    registry.register("staffroom.door.frame", srframe);
    const srleaf = kit.box("staffroom.door.leaf", 0.06, 2.02, 1.06, mats.door, scene, root);
    srleaf.position = new Vector3(SR_LEAF_X, 1.01, SRD_Z);
    registry.register("staffroom.door.leaf", srleaf);
    const srpane = kit.plane("staffroom.door.pane", 0.5, 0.62, doorGlassMaterial(scene), scene);
    srpane.parent = srleaf;
    srpane.position = new Vector3(0.032, 0.52, 0);
    srpane.rotation.y = Math.PI / 2;
    const srpull = kit.box("staffroom.door.pull", 0.045, 0.34, 0.04, mats.steel, scene);
    srpull.parent = srleaf;
    srpull.position = new Vector3(0.055, -0.02, -0.38);
    const srPlaque = kit.plane("staffroom.door.plaque", 0.3, 0.1, paperMaterial(scene), scene);
    srPlaque.parent = srleaf;
    srPlaque.position = new Vector3(0.033, 0.28, 0);
    srPlaque.rotation.y = Math.PI / 2;
    kit.collider("staffroom.door.col", 0.08, 2.02, 1.06, new Vector3(0, 0, 0), scene, srleaf);
    // interior shell — concrete service space, mirrored from archives
    const srX0 = C.xHalf; // 1.8 wall face
    const srX1 = srX0 + 2.35; // back face 4.15
    const srZ0 = SR_Z0 + 0.08;
    const srZ1 = SR_Z1 - 0.08;
    const srC = { x: (srX0 + srX1) / 2, z: (srZ0 + srZ1) / 2 };
    const srfloor = kit.box(
      "dress.staffroom.floor",
      srX1 - srX0 + 0.2,
      0.06,
      srZ1 - srZ0 + 0.24,
      mats.concrete,
      scene,
      root,
    );
    srfloor.position = new Vector3(srC.x, -0.02, srC.z);
    const srceil = kit.box(
      "dress.staffroom.ceil",
      srX1 - srX0 + 0.2,
      0.08,
      srZ1 - srZ0 + 0.24,
      mats.concrete,
      scene,
      root,
    );
    srceil.position = new Vector3(srC.x, 2.42, srC.z);
    for (const [rz, tag] of [
      [srZ0, "n"],
      [srZ1, "s"],
    ] as const) {
      const rwall = kit.box(
        `dress.staffroom.wall.${tag}`,
        srX1 - srX0 + 0.2,
        2.5,
        0.1,
        mats.concrete,
        scene,
        root,
      );
      rwall.position = new Vector3(srC.x, 1.22, rz);
      colliders.push(
        kit.collider(
          `staffroom.wallCol.${tag}`,
          srX1 - srX0 + 0.2,
          2.5,
          0.1,
          rwall.position.clone(),
          scene,
          root,
        ),
      );
    }
    const srback = kit.box("dress.staffroom.back", 0.1, 2.5, srZ1 - srZ0 + 0.2, mats.concrete, scene, root);
    srback.position = new Vector3(srX1 + 0.02, 1.22, srC.z);
    colliders.push(
      kit.collider("staffroom.backCol", 0.12, 2.5, srZ1 - srZ0 + 0.24, srback.position.clone(), scene, root),
    );
    // locker bank along the back wall — five steel units with vents,
    // one door the locker.* anomalies can swing on its own copy
    const lockerRow = new TransformNode("staffroom.lockers", scene);
    lockerRow.parent = root;
    registry.register("staffroom.lockers", lockerRow);
    const lockerCases: kit.BoxPart[] = [];
    const lockerVents: kit.BoxPart[] = [];
    const lockerHandles: kit.BoxPart[] = [];
    for (let li = 0; li < 5; li++) {
      const lz = srZ0 + 0.24 + li * 0.34;
      lockerCases.push({ x: srX1 - 0.22, y: 0.95, z: lz, w: 0.36, h: 1.9, d: 0.3 });
      for (const vy of [0.62, 0.68, 0.74]) {
        lockerVents.push({
          x: srX1 - 0.42,
          y: 1.55 + (vy - 0.68),
          z: lz,
          w: 0.02,
          h: 0.02,
          d: 0.2,
        });
      }
      lockerHandles.push({ x: srX1 - 0.42, y: 0.98, z: lz + 0.1, w: 0.03, h: 0.09, d: 0.03 });
    }
    // These fixtures have no independently animated parts; batch by finish
    // while keeping the registered room assembly intact. The five carcases,
    // fifteen vents and five pulls become three static draw calls.
    kit.boxBatch("dress.staffroom.lockers.cases", lockerCases, mats.steel, scene, lockerRow);
    kit.boxBatch("dress.staffroom.lockers.vents", lockerVents, mats.rubber, scene, lockerRow);
    kit.boxBatch("dress.staffroom.lockers.handles", lockerHandles, mats.rubber, scene, lockerRow);
    colliders.push(
      kit.collider(
        "staffroom.lockerCol",
        0.4,
        1.95,
        5 * 0.34 + 0.2,
        new Vector3(srX1 - 0.22, 0.95, srZ0 + 0.24 + 2 * 0.34),
        scene,
        root,
      ),
    );
    // bench mid-room + wall hooks, one bag hanging
    const bench = kit.box("dress.staffroom.bench", 1.1, 0.42, 0.34, mats.rubber, scene, root);
    bench.position = new Vector3(srX0 + 1.1, 0.21, srZ1 - 0.32);
    colliders.push(kit.collider("staffroom.benchCol", 1.1, 0.45, 0.36, bench.position.clone(), scene, root));
    for (let hi = 0; hi < 4; hi++) {
      const hook = kit.box(`dress.staffroom.hook.${hi}`, 0.03, 0.05, 0.03, mats.steel, scene, root);
      hook.position = new Vector3(srX0 + 0.06, 1.62, srZ0 + 0.18 + hi * 0.3);
    }
    const bag = kit.box("dress.staffroom.bag", 0.14, 0.26, 0.18, mats.rubber, scene, root);
    bag.position = new Vector3(srX0 + 0.14, 1.44, srZ0 + 0.48);
    // caged lamp + wash/pad — the lit-room read like the archives
    const lampCage = kit.box("dress.staffroom.lampCage", 0.14, 0.16, 0.14, mats.steel, scene, root);
    lampCage.position = new Vector3(srX1 - 0.12, 2.3, srC.z);
    const lampCoreMat = new StandardMaterial("mat.staffroom.lampCore", scene);
    lampCoreMat.diffuseColor = new Color3(0.1, 0.09, 0.07);
    lampCoreMat.emissiveColor = new Color3(0.2, 0.14, 0.06);
    lampCoreMat.specularColor = new Color3(0.02, 0.02, 0.02);
    const lampCore = kit.box("dress.staffroom.lampCore", 0.1, 0.1, 0.1, lampCoreMat, scene, root);
    lampCore.position = new Vector3(srX1 - 0.14, 2.3, srC.z);
    const srwash = new StandardMaterial("mat.staffroom.wash", scene);
    srwash.diffuseColor = new Color3(0.3, 0.22, 0.12);
    srwash.emissiveColor = new Color3(0.18, 0.13, 0.05);
    srwash.specularColor = new Color3(0, 0, 0);
    const srwashP = kit.plane("dress.staffroom.wash", srZ1 - srZ0 - 0.1, 1.9, srwash, scene, root);
    srwashP.position = new Vector3(srX1 - 0.045, 1.15, srC.z);
    srwashP.rotation.y = -Math.PI / 2;
    const srpadMat = new StandardMaterial("mat.staffroom.pad", scene);
    srpadMat.diffuseColor = new Color3(0.38, 0.29, 0.15);
    srpadMat.emissiveColor = new Color3(0.22, 0.16, 0.06);
    srpadMat.specularColor = new Color3(0, 0, 0);
    const srpad = kit.plane("dress.staffroom.pad", 1.5, srZ1 - srZ0 - 0.08, srpadMat, scene, root);
    srpad.position = new Vector3(srX0 + 0.85, 0.015, srC.z);
    srpad.rotation.x = -Math.PI / 2;
    srpad.rotation.z = Math.PI / 2;
    for (const [jz, tag] of [
      [SR_Z0, "n"],
      [SR_Z1, "s"],
    ] as const) {
      const jamb = kit.box(`dress.staffroom.jamb.${tag}`, 0.2, 2.1, 0.14, mats.steel, scene, root);
      jamb.position = new Vector3(C.xHalf - 0.08, 1.05, jz);
      colliders.push(
        kit.collider(`staffroom.jambCol.${tag}`, 0.22, 2.1, 0.14, jamb.position.clone(), scene, root),
      );
    }
  }

  // Notice board + posters right wall z 6–9
  const corkTexture = new DynamicTexture("tex.noticeBacking.cork", { width: 384, height: 256 }, scene, false);
  const corkContext = corkTexture.getContext() as unknown as CanvasRenderingContext2D;
  const corkPixels = corkContext.createImageData(384, 256);
  const corkNoise = new RngStream("loop.dressing", runSeed, "notice-board-cork");
  for (let i = 0; i < corkPixels.data.length; i += 4) {
    const grain = corkNoise.range(-13, 13);
    const fleck = corkNoise.chance(0.035) ? corkNoise.range(-18, 24) : 0;
    corkPixels.data[i] = Math.max(0, Math.min(255, Math.round(103 + grain + fleck)));
    corkPixels.data[i + 1] = Math.max(0, Math.min(255, Math.round(68 + grain * 0.72 + fleck * 0.55)));
    corkPixels.data[i + 2] = Math.max(0, Math.min(255, Math.round(42 + grain * 0.48 + fleck * 0.3)));
    corkPixels.data[i + 3] = 255;
  }
  corkContext.putImageData(corkPixels, 0, 0);
  corkTexture.update(false);
  const noticeBacking = new StandardMaterial("mat.noticeBacking", scene);
  noticeBacking.diffuseTexture = corkTexture;
  noticeBacking.specularColor = new Color3(0.012, 0.009, 0.006);
  noticeBacking.emissiveColor = Color3.Black();
  const board = kit.box("notice.board", 0.05, 1.1, 1.6, noticeBacking, scene, root);
  board.position = new Vector3(C.xHalf - 0.08, 1.7, 7);
  registry.register("notice.board", board);
  // Thin aluminum perimeter trims the cork-backed board and gives its edge
  // a manufactured profile instead of a black rubber slab silhouette.
  for (const [tag, y] of [
    ["top", 0.535],
    ["bottom", -0.535],
  ] as const) {
    const rail = kit.box(`notice.frame.${tag}`, 0.018, 0.03, 1.64, mats.steel, scene, root);
    rail.parent = board;
    rail.position = new Vector3(-0.032, y, 0);
  }
  for (const [tag, z] of [
    ["north", -0.785],
    ["south", 0.785],
  ] as const) {
    const rail = kit.box(`notice.frame.${tag}`, 0.018, 1.1, 0.03, mats.steel, scene, root);
    rail.parent = board;
    rail.position = new Vector3(-0.032, 0, z);
  }
  // pinned notices — children of the board so notice.* anomalies carry
  // them. Local −x is the corridor face.
  const papers: [number, number, number][] = [
    [-0.28, 0.32, 0.03],
    [0.18, 0.28, -0.02],
    [-0.05, -0.1, 0.02],
    [0.35, -0.18, -0.03],
    [-0.38, -0.25, 0.05],
  ];
  papers.forEach(([pz, py, tilt], i) => {
    const sheet = kit.plane(`notice.sheet.${i}`, 0.24, 0.32, paperMaterial(scene), scene);
    sheet.parent = board;
    sheet.position = new Vector3(-0.028, py, pz);
    sheet.rotation.y = Math.PI / 2; // front face toward corridor (−x)
    sheet.rotation.z = tilt;
  });
  mats.poster.forEach((pm, i) => {
    const p = kit.plane(`poster.${i}`, 0.55, 0.82, pm, scene, root);
    p.position = new Vector3(-C.xHalf + 0.065, 1.75, 4.5 + i * 1.1);
    p.rotation.y = -Math.PI / 2;
    registry.register(`poster.${i}`, p);
    // recessed frame — child of the poster so poster.* anomalies carry it
    const pframe = kit.box(`poster.${i}.frame`, 0.62, 0.89, 0.025, mats.steel, scene);
    pframe.parent = p;
    pframe.position = new Vector3(0, 0, 0.013);
  });

  // Hanging totems — the wayfinding rhythm: ARCHIVES over the records
  // bank, INSPECTION LOOP 7 over the mid-route
  const totem = kit.hangingSign("sign.totem.north", mats, scene, root, registry, C.height);
  totem.position.x = 0;
  totem.position.z = 12;
  const totemMid = kit.hangingSign("sign.totem.mid", mats, scene, root, registry, C.height);
  totemMid.position.x = 0;
  totemMid.position.z = 38;

  // bench LEFT z≈16
  const bench = kit.bench(mats, scene, root, registry);
  bench.position = new Vector3(-C.xHalf + 0.45, 0, 16);

  // recessed service door RIGHT z≈15.5 — baseline shut; door.ajar opens it
  for (const jz of [15.05, 15.95]) {
    const sj = kit.box(`service.door.jamb.${jz}`, 0.14, 2.2, 0.12, mats.steel, scene, root);
    sj.position = new Vector3(C.xHalf - 0.07, 1.1, jz);
    registry.register(`service.door.jamb.${jz}`, sj);
  }
  const sframe = kit.box("service.door.frame", 0.14, C.height - 2.06, 1.0, mats.steel, scene, root);
  sframe.position = new Vector3(C.xHalf - 0.07, 2.06 + (C.height - 2.06) / 2, 15.5);
  const sslit = kit.box("service.door.slit", 0.02, 2.05, 0.8, mats.rubber, scene, root);
  sslit.position = new Vector3(C.xHalf - 0.1, 1.02, 15.5);
  const sleaf = kit.box("service.door.leaf", 0.06, 2.1, 0.88, mats.door, scene, root);
  sleaf.position = new Vector3(C.xHalf - 0.12, 1.05, 15.5);
  registry.register("service.door.frame", sframe);
  registry.register("service.door.leaf", sleaf);
  registry.register("service.door.slit", sslit);
  // leaf collider owns the doorway until service.stairwell/door.ajar opens it
  kit.collider("service.door.col", 0.08, 2.02, 0.94, new Vector3(0, 0, 0), scene, sleaf);
  // leaf hardware — parented so it rides door.ajar's swing
  const svcHandle = kit.box("service.door.handle", 0.045, 0.34, 0.04, mats.steel, scene);
  svcHandle.parent = sleaf;
  svcHandle.position = new Vector3(-0.055, 0.02, 0.32);
  for (const [hy, htag] of [
    [-0.55, "lo"],
    [0.45, "hi"],
  ] as const) {
    const hinge = kit.box(`service.door.hinge.${htag}`, 0.02, 0.14, 0.05, mats.steel, scene);
    hinge.parent = sleaf;
    hinge.position = new Vector3(-0.04, hy, -0.38);
  }
  const svcPush = kit.box("service.door.push", 0.02, 0.3, 0.18, mats.steel, scene);
  svcPush.parent = sleaf;
  svcPush.position = new Vector3(-0.04, 0, 0.1);
  const svcKick = kit.box("service.door.kick", 0.02, 0.24, 0.78, mats.steel, scene);
  svcKick.parent = sleaf;
  svcKick.position = new Vector3(-0.04, -0.78, 0);
  const svcPlaque = kit.plane("service.door.plaque", 0.3, 0.1, paperMaterial(scene), scene);
  svcPlaque.parent = sleaf;
  svcPlaque.position = new Vector3(-0.033, 0.35, 0);
  svcPlaque.rotation.y = Math.PI / 2;

  // fire cabinet RIGHT z≈18
  const cabFire = kit.fireCabinet(mats, scene, root, registry);
  cabFire.position = new Vector3(C.xHalf - 0.12, 1.4, 18);

  // wall phone niche RIGHT z≈13.2 — the dead corridor handset between
  // the directory and the service door
  const phone = new TransformNode("prop.phone", scene);
  phone.parent = root;
  phone.position = new Vector3(C.xHalf - 0.05, 1.45, 13.2);
  registry.register("prop.phone", phone);
  const pBack = kit.box("prop.phone.back", 0.07, 0.52, 0.34, mats.steel, scene);
  pBack.parent = phone;
  const pFace = kit.box("prop.phone.face", 0.05, 0.42, 0.26, mats.rubber, scene);
  pFace.parent = phone;
  pFace.position = new Vector3(-0.045, -0.02, 0);
  // drawn face plate: cradle, dial card, keypad, LINE lamp
  const phoneMat = new StandardMaterial("mat.phoneFace", scene);
  phoneMat.diffuseTexture = makePhoneFace(scene);
  phoneMat.specularColor = Color3.Black();
  phoneMat.emissiveColor = new Color3(0.07, 0.07, 0.07);
  const pPlate = kit.plane("prop.phone.plate", 0.24, 0.4, phoneMat, scene);
  pPlate.parent = phone;
  pPlate.position = new Vector3(-0.071, -0.02, 0);
  pPlate.rotation.y = Math.PI / 2; // corridor side is local −x
  const handset = kit.box("prop.phone.handset", 0.045, 0.2, 0.05, mats.rubber, scene);
  handset.parent = phone;
  handset.position = new Vector3(-0.075, 0.06, -0.1);
  const cord = kit.box("prop.phone.cord", 0.012, 0.3, 0.012, mats.rubber, scene);
  cord.parent = phone;
  cord.position = new Vector3(-0.06, -0.18, -0.06);
  const pLamp = kit.box("prop.phone.lamp", 0.02, 0.03, 0.03, mats.trofferDim, scene);
  pLamp.parent = phone;
  pLamp.position = new Vector3(-0.075, 0.21, 0.1);

  // drinking fountain RIGHT z≈38 — wall-hung stainless basin by the
  // clinic zone
  const fountainSteel = mats.wallPanel.clone("mat.fountain.stainless");
  fountainSteel.albedoTexture = null;
  fountainSteel.metallicTexture = null;
  fountainSteel.bumpTexture = null;
  fountainSteel.useRoughnessFromMetallicTextureGreen = false;
  fountainSteel.albedoColor = new Color3(0.68, 0.7, 0.72);
  fountainSteel.emissiveColor = new Color3(0.035, 0.035, 0.035);
  fountainSteel.metallic = 0.05;
  fountainSteel.roughness = 0.38;
  fountainSteel.environmentIntensity = 0.9;
  const fountain = new TransformNode("prop.fountain", scene);
  fountain.parent = root;
  fountain.position = new Vector3(C.xHalf - 0.16, 0.85, 38);
  registry.register("prop.fountain", fountain);
  const fBack = kit.box("prop.fountain.back", 0.08, 0.62, 0.42, fountainSteel, scene);
  fBack.parent = fountain;
  fBack.position = new Vector3(0.05, 0.31, 0);
  // Thin steel panels make a hollow basin. The split floor leaves a real
  // drain opening instead of a drain dot sitting on a solid block.
  const basinFloor = [
    { x: -0.23, z: 0, w: 0.12, d: 0.4 },
    { x: -0.05, z: 0, w: 0.12, d: 0.4 },
    { x: -0.14, z: -0.0725, w: 0.06, d: 0.255 },
    { x: -0.14, z: 0.1525, w: 0.06, d: 0.095 },
  ];
  basinFloor.forEach(({ x, z, w, d }, i) => {
    const panel = kit.box(
      i === 0 ? "prop.fountain.basin" : `prop.fountain.basin.floor.${i}`,
      w,
      0.024,
      d,
      fountainSteel,
      scene,
      fountain,
    );
    panel.position = new Vector3(x, -0.058, z);
  });
  for (const [id, x, z, w, d] of [
    ["front", -0.3, 0, 0.02, 0.44],
    ["back", 0.02, 0, 0.02, 0.44],
    ["left", -0.14, -0.21, 0.34, 0.02],
    ["right", -0.14, 0.21, 0.34, 0.02],
  ] as const) {
    const wall = kit.box(`prop.fountain.basin.wall.${id}`, w, 0.14, d, fountainSteel, scene, fountain);
    wall.position = new Vector3(x, 0, z);
  }
  basinFloor.forEach(({ x, z, w, d }, i) => {
    const well = kit.box(
      i === 0 ? "prop.fountain.well" : `prop.fountain.well.${i}`,
      Math.max(0.01, w - 0.012),
      0.003,
      Math.max(0.01, d - 0.012),
      mats.rubber,
      scene,
      fountain,
    );
    well.position = new Vector3(x, -0.046, z);
  });
  const fRim = kit.box("prop.fountain.rim", 0.025, 0.025, 0.46, fountainSteel, scene, fountain);
  fRim.position = new Vector3(-0.3, 0.082, 0);
  for (const [id, x, z, w, d] of [
    ["back", 0.02, 0, 0.025, 0.46],
    ["left", -0.14, -0.21, 0.34, 0.025],
    ["right", -0.14, 0.21, 0.34, 0.025],
  ] as const) {
    const rail = kit.box(`prop.fountain.rim.${id}`, w, 0.025, d, fountainSteel, scene, fountain);
    rail.position = new Vector3(x, 0.082, z);
  }
  const bubbler = CreateCylinder(
    "prop.fountain.bubbler",
    { height: 0.05, diameter: 0.035, tessellation: 10 },
    scene,
  );
  bubbler.material = fountainSteel;
  bubbler.parent = fountain;
  bubbler.position = new Vector3(-0.02, 0.12, -0.12);
  const bubblerSpout = CreateCylinder(
    "prop.fountain.bubbler.spout",
    { height: 0.105, diameter: 0.012, tessellation: 12 },
    scene,
  );
  bubblerSpout.material = fountainSteel;
  bubblerSpout.parent = fountain;
  bubblerSpout.rotation.z = Math.PI / 2;
  bubblerSpout.position = new Vector3(-0.066, 0.143, -0.12);
  const bubblerHead = CreateCylinder(
    "prop.fountain.bubbler.aerator",
    { height: 0.025, diameter: 0.028, tessellation: 16 },
    scene,
  );
  bubblerHead.material = fountainSteel;
  bubblerHead.parent = fountain;
  bubblerHead.position = new Vector3(-0.115, 0.149, -0.12);
  const bubblerAperture = CreateCylinder(
    "prop.fountain.bubbler.aperture",
    { height: 0.002, diameter: 0.011, tessellation: 12 },
    scene,
  );
  bubblerAperture.material = mats.rubber;
  bubblerAperture.parent = fountain;
  bubblerAperture.position = new Vector3(-0.115, 0.163, -0.12);
  const fDrain = CreateTorus(
    "prop.fountain.drain",
    { diameter: 0.05, thickness: 0.006, tessellation: 16 },
    scene,
  );
  fDrain.material = fountainSteel;
  fDrain.parent = fountain;
  fDrain.position = new Vector3(-0.14, -0.043, 0.08);
  const drainOpening = CreateCylinder(
    "prop.fountain.drain.opening",
    { height: 0.002, diameter: 0.034, tessellation: 12 },
    scene,
  );
  drainOpening.material = mats.rubber;
  drainOpening.parent = fountain;
  drainOpening.position = new Vector3(-0.14, -0.052, 0.08);
  // Splash lip and mounting bolts at the wall side.
  const fLip = kit.box("prop.fountain.lip", 0.02, 0.05, 0.44, fountainSteel, scene, fountain);
  fLip.position = new Vector3(0.025, 0.11, 0);
  for (const z of [-0.15, 0.15]) {
    const bolt = CreateCylinder(
      `prop.fountain.mount.${z}`,
      { height: 0.012, diameter: 0.02, tessellation: 8 },
      scene,
    );
    bolt.material = fountainSteel;
    bolt.parent = fountain;
    bolt.rotation.z = Math.PI / 2;
    bolt.position = new Vector3(0.002, 0.46, z);
  }
  // Bottle trap below the drain, with its outlet and escutcheon entering the
  // wall. A separate riser feeds the bubbler through a small shutoff valve.
  const tailpiece = CreateCylinder(
    "prop.fountain.trap.tailpiece",
    { height: 0.1, diameter: 0.022, tessellation: 12 },
    scene,
  );
  tailpiece.material = fountainSteel;
  tailpiece.parent = fountain;
  tailpiece.position = new Vector3(-0.14, -0.096, 0.08);
  const trap = CreateCylinder(
    "prop.fountain.trap.body",
    { height: 0.16, diameter: 0.09, tessellation: 16 },
    scene,
  );
  trap.material = fountainSteel;
  trap.parent = fountain;
  trap.position = new Vector3(-0.14, -0.24, 0.08);
  const trapOutlet = CreateCylinder(
    "prop.fountain.trap.outlet",
    { height: 0.24, diameter: 0.022, tessellation: 12 },
    scene,
  );
  trapOutlet.material = fountainSteel;
  trapOutlet.parent = fountain;
  trapOutlet.rotation.z = Math.PI / 2;
  trapOutlet.position = new Vector3(-0.02, -0.23, 0.08);
  const trapCleanout = CreateCylinder(
    "prop.fountain.trap.cleanout",
    { height: 0.008, diameter: 0.045, tessellation: 12 },
    scene,
  );
  trapCleanout.material = fountainSteel;
  trapCleanout.parent = fountain;
  trapCleanout.rotation.z = Math.PI / 2;
  trapCleanout.position = new Vector3(-0.187, -0.28, 0.08);
  const wallEscutcheon = CreateCylinder(
    "prop.fountain.trap.escutcheon",
    { height: 0.008, diameter: 0.06, tessellation: 16 },
    scene,
  );
  wallEscutcheon.material = fountainSteel;
  wallEscutcheon.parent = fountain;
  wallEscutcheon.rotation.z = Math.PI / 2;
  wallEscutcheon.position = new Vector3(0.09, -0.23, 0.08);
  const supply = CreateCylinder(
    "prop.fountain.supply",
    { height: 0.27, diameter: 0.016, tessellation: 12 },
    scene,
  );
  supply.material = fountainSteel;
  supply.parent = fountain;
  supply.position = new Vector3(0.07, -0.015, -0.12);
  const supplyJoin = CreateCylinder(
    "prop.fountain.supply.join",
    { height: 0.09, diameter: 0.016, tessellation: 12 },
    scene,
  );
  supplyJoin.material = fountainSteel;
  supplyJoin.parent = fountain;
  supplyJoin.rotation.z = Math.PI / 2;
  supplyJoin.position = new Vector3(0.025, 0.105, -0.12);
  const supplyValve = CreateCylinder(
    "prop.fountain.supply.valve",
    { height: 0.04, diameter: 0.04, tessellation: 12 },
    scene,
  );
  supplyValve.material = fountainSteel;
  supplyValve.parent = fountain;
  supplyValve.position = new Vector3(0.07, -0.1, -0.12);
  const supplyHandle = kit.box(
    "prop.fountain.supply.handle",
    0.01,
    0.05,
    0.025,
    mats.cabinetRed,
    scene,
    fountain,
  );
  supplyHandle.position = new Vector3(0.07, -0.075, -0.12);
  const fButton = kit.box("prop.fountain.btn", 0.03, 0.03, 0.06, mats.rubber, scene);
  fButton.parent = fountain;
  fButton.position = new Vector3(-0.14, 0.02, 0.24);
  colliders.push(
    kit.collider("prop.fountain.col", 0.42, 0.75, 0.5, new Vector3(C.xHalf - 0.18, 0.75, 38), scene, root),
  );

  // extinguisher on the wall beside the cabinet — the anomaly target is the
  // whole unit: bracket + cylinder + valve + hose stub
  const ext = new TransformNode("prop.extinguisher", scene);
  ext.parent = root;
  ext.position = new Vector3(C.xHalf - 0.2, 0.78, 18.55);
  const extBody = CreateCylinder("prop.ext.body", { height: 0.42, diameter: 0.13, tessellation: 14 }, scene);
  extBody.material = mats.cabinetRed;
  extBody.parent = ext;
  const extTop = CreateCylinder("prop.ext.top", { height: 0.07, diameter: 0.05, tessellation: 10 }, scene);
  extTop.material = mats.steel;
  extTop.parent = ext;
  extTop.position.y = 0.24;
  const extHose = kit.box("prop.ext.hose", 0.025, 0.18, 0.03, mats.rubber, scene, ext);
  extHose.position = new Vector3(0.045, 0.13, 0);
  const extBracket = kit.box("prop.ext.bracket", 0.04, 0.3, 0.16, mats.rubber, scene, root);
  extBracket.position = new Vector3(C.xHalf - 0.2 + 0.05, 0.78 + 0.02, 18.55);
  registry.register("prop.extinguisher", ext);

  // vent grilles at the ambience anchors (high on the walls)
  const ventSpots: [number, number][] = [
    [-1, 8],
    [1, 37.8],
    [-1, 50],
  ];
  ventSpots.forEach(([sx, vz], i) => {
    const g = kit.box(`vent.grille.${i}`, 0.08, 0.4, 0.9, mats.steel, scene, root);
    g.position = new Vector3(sx * (C.xHalf - 0.04), C.height - 0.1, vz);
    const throat = kit.box(`vent.grille.${i}.throat`, 0.008, 0.34, 0.84, mats.rubber, scene, g);
    throat.position = new Vector3(-sx * 0.045, 0, 0);
    for (let s = 0; s < 4; s++) {
      const sl = kit.box(`vent.grille.${i}.slat.${s}`, 0.03, 0.05, 0.8, mats.steel, scene, g);
      sl.position = new Vector3(-sx * 0.05, -0.14 + s * 0.1, 0);
      sl.rotation.z = sx * 0.18;
    }
    registry.register(`vent.grille.${i}`, g);
  });

  // ─── the wicket — a sealed fare line on the east entry stretch.
  // Four pedestals make three gate lanes against the wall, smoked
  // paddles shut for the night, lane lamps dark. A shuttered ROUTE 7
  // clerk desk mounts proud of the wall just past the row. Leaves,
  // lane lamps, and the booth's window/shutter/lamp register so
  // anomalies can own them; every static part is dress.* for the merge.
  {
    const gateMetal = mats.steel.clone("mat.gate.metal");
    gateMetal.albedoColor = new Color3(0.36, 0.375, 0.37);
    gateMetal.metallic = 0.42;
    gateMetal.roughness = 0.66;
    gateMetal.environmentIntensity = 0.62;
    const gateCap = new StandardMaterial("mat.gate.cap", scene);
    gateCap.diffuseColor = new Color3(0.1, 0.11, 0.105);
    gateCap.specularColor = new Color3(0.16, 0.17, 0.165);
    gateCap.specularPower = 36;
    const gateServicePanel = new StandardMaterial("mat.gate.servicePanel", scene);
    gateServicePanel.diffuseColor = new Color3(0.24, 0.26, 0.25);
    gateServicePanel.specularColor = new Color3(0.16, 0.17, 0.165);
    gateServicePanel.specularPower = 40;
    const readerTexture = new DynamicTexture("tex.gate.reader", { width: 128, height: 80 }, scene, true);
    const readerCtx = readerTexture.getContext() as unknown as CanvasRenderingContext2D;
    readerCtx.fillStyle = "#263332";
    readerCtx.fillRect(0, 0, 128, 80);
    readerCtx.strokeStyle = "rgba(167,190,177,0.75)";
    readerCtx.lineWidth = 4;
    readerCtx.strokeRect(7, 7, 114, 66);
    readerCtx.lineWidth = 5;
    readerCtx.beginPath();
    readerCtx.arc(62, 43, 12, -0.9, 0.9);
    readerCtx.stroke();
    readerCtx.beginPath();
    readerCtx.arc(62, 43, 23, -0.9, 0.9);
    readerCtx.stroke();
    readerTexture.update();
    const readerMat = new StandardMaterial("mat.gate.reader", scene);
    readerMat.diffuseTexture = readerTexture;
    readerMat.emissiveTexture = readerTexture;
    readerMat.emissiveColor = new Color3(0.18, 0.2, 0.18);
    readerMat.specularColor = new Color3(0.12, 0.14, 0.14);
    const gateGlassMat = new StandardMaterial("mat.gate.glass", scene);
    // Smoked polycarbonate leaves: the tint is visible at corridor distance,
    // while transparency still keeps the closed lane readable behind them.
    gateGlassMat.diffuseColor = new Color3(0.16, 0.2, 0.18);
    gateGlassMat.specularColor = new Color3(0.14, 0.16, 0.15);
    gateGlassMat.specularPower = 48;
    gateGlassMat.alpha = 0.36;
    gateGlassMat.alphaMode = Constants.ALPHA_COMBINE;
    const gateGlassMark = new StandardMaterial("mat.gate.glassMark", scene);
    gateGlassMark.diffuseColor = new Color3(0.68, 0.48, 0.16);
    gateGlassMark.emissiveColor = new Color3(0.045, 0.028, 0.008);
    gateGlassMark.specularColor = new Color3(0.08, 0.06, 0.03);
    const GATE_X = 1.26; // pedestal line centre — row spans x0.77→1.75
    const PED_H = 0.95;
    for (const [pi, pz] of [5.0, 6.6, 8.2, 9.8].entries()) {
      const contact = kit.plane(`dress.contact.gate.${pi}`, 0.64, 0.54, mats.contactShadow, scene, root);
      contact.rotation.x = -Math.PI / 2;
      contact.position = new Vector3(GATE_X, 0.007, pz);
      const body = kit.roundedBox(`dress.gate.ped.${pi}`, 0.42, PED_H, 0.34, gateMetal, scene, root);
      body.position = new Vector3(GATE_X, PED_H / 2, pz);
      const kick = kit.box(`dress.gate.kick.${pi}`, 0.44, 0.07, 0.36, gateMetal, scene, root);
      kick.position = new Vector3(GATE_X, 0.035, pz);
      const pedCap = kit.box(`dress.gate.cap.${pi}`, 0.46, 0.04, 0.36, gateCap, scene, root);
      pedCap.position = new Vector3(GATE_X, PED_H + 0.02, pz);
      const pad = kit.box(`dress.gate.pad.${pi}`, 0.18, 0.022, 0.14, gateCap, scene, root);
      pad.position = new Vector3(GATE_X + 0.1, PED_H + 0.045, pz - 0.03);
      const reader = kit.box(`dress.gate.reader.${pi}`, 0.14, 0.008, 0.09, readerMat, scene, root);
      reader.position = new Vector3(GATE_X + 0.1, PED_H + 0.06, pz - 0.03);
      for (const face of [-1, 1] as const) {
        const accessPanel = kit.box(
          `dress.gate.panel.${pi}.${face < 0 ? "n" : "s"}`,
          0.31,
          0.26,
          0.008,
          gateServicePanel,
          scene,
          root,
        );
        accessPanel.position = new Vector3(GATE_X, 0.36, pz + face * 0.174);
        for (const [sx, sy] of [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ] as const) {
          const fastener = kit.box(
            `dress.gate.fastener.${pi}.${face}.${sx}.${sy}`,
            0.018,
            0.018,
            0.006,
            gateMetal,
            scene,
            root,
          );
          fastener.position = new Vector3(GATE_X + sx * 0.12, 0.36 + sy * 0.095, pz + face * 0.18);
        }
      }
    }
    for (const [li, lz] of [5.8, 7.4, 9.0].entries()) {
      // lane lamp on the south pedestal's top at the lane mouth — dark
      // tonight; per-lane material so an anomaly can light ONE only
      const lampMat = new StandardMaterial(`mat.gate.lamp.${li}`, scene);
      lampMat.diffuseColor = new Color3(0.02, 0.02, 0.02);
      lampMat.specularColor = Color3.Black();
      lampMat.emissiveColor = new Color3(0.015, 0.015, 0.015);
      const lamp = kit.box(`gate.lamp.${li}`, 0.16, 0.015, 0.07, lampMat, scene, root);
      lamp.position = new Vector3(GATE_X + 0.3, PED_H + 0.048, lz + 0.72);
      registry.register(`gate.lamp.${li}`, lamp);
      // shut paddles: north leaf hinges off the north pedestal's face,
      // south off the south — they meet a hand's width shy of mid-lane
      for (const [side, hingeZ, sgn] of [
        ["n", lz - 0.67, 1],
        ["s", lz + 0.67, -1],
      ] as const) {
        const leaf = new TransformNode(`gate.leaf.${li}.${side}`, scene);
        leaf.parent = root;
        leaf.position = new Vector3(GATE_X, 0.62, hingeZ);
        const paddle = kit.box(`gate.leaf.${li}.${side}.paddle`, 0.025, 0.55, 0.6, gateGlassMat, scene, leaf);
        paddle.position = new Vector3(0, 0, sgn * 0.33);
        // Pressed-metal top and bottom channels give the thin panel a real
        // edge, hide its raw cut, and make its swing legible against the
        // tiled floor without turning the transparent face into a dark block.
        const edgeCaps: kit.BoxPart[] = [];
        for (const face of [-1, 1]) {
          for (const y of [-0.267, 0.267]) {
            edgeCaps.push({
              x: face * 0.014,
              y,
              z: sgn * 0.33,
              w: 0.009,
              h: 0.026,
              d: 0.63,
            });
          }
        }
        kit.boxBatch(`gate.leaf.${li}.${side}.edgeCaps`, edgeCaps, gateMetal, scene, leaf);
        kit.boxBatch(
          `gate.leaf.${li}.${side}.hardware`,
          [
            { x: 0, y: 0, z: 0, w: 0.052, h: 0.52, d: 0.052 },
            { x: 0, y: -0.23, z: 0, w: 0.076, h: 0.035, d: 0.076 },
            { x: 0, y: 0.23, z: 0, w: 0.076, h: 0.035, d: 0.076 },
            { x: 0, y: 0, z: sgn * 0.62, w: 0.038, h: 0.52, d: 0.032 },
          ],
          gateMetal,
          scene,
          leaf,
        );
        kit.boxBatch(
          `gate.leaf.${li}.${side}.safetyBands`,
          [-1, 1].map((face) => ({
            x: face * 0.016,
            y: -0.015,
            z: sgn * 0.33,
            w: 0.004,
            h: 0.026,
            d: 0.44,
          })),
          gateGlassMark,
          scene,
          leaf,
        );
        registry.register(`gate.leaf.${li}.${side}`, leaf);
      }
      // one collider per lane — the wicket is shut tonight, nobody passes
      colliders.push(
        kit.collider(`gate.lane.col.${li}`, 1.0, 0.95, 1.3, new Vector3(GATE_X, PED_H / 2, lz), scene, root),
      );
      // tactile queue pad on the corridor side of each lane — thin box,
      // floor planes do not render in the corridor (arc16 trap)
      const queue = kit.box(`dress.wicket.queue.${li}`, 0.5, 0.012, 0.4, mats.domePad, scene, root);
      queue.position = new Vector3(0.55, 0.008, lz);
    }
    const wicketSignAnchor = new TransformNode("wicket.sign.anchor", scene);
    wicketSignAnchor.parent = root;
    wicketSignAnchor.position = new Vector3(1.0, 0, 7.4);
    kit.hangingSign("sign.wicket", mats, scene, wicketSignAnchor, registry, C.height);

    // ROUTE 7 clerk desk — a shallow booth mounted proud of the wall
    // north of the gates, its window down behind a roller shutter
    const booth = kit.roundedBox("dress.wicket.booth", 0.38, 2.3, 1.6, mats.wallPanel, scene, root);
    booth.position = new Vector3(1.61, 1.15, 12.5);
    // A worn phenolic service ledge with a stainless front nosing. The old
    // rubber block read as a black void when seen close to the wicket.
    const counterTexture = new DynamicTexture(
      "tex.wicket.counter",
      { width: 256, height: 256 },
      scene,
      false,
    );
    const counterContext = counterTexture.getContext() as unknown as CanvasRenderingContext2D;
    const counterPixels = counterContext.createImageData(256, 256);
    const counterNoise = new RngStream("loop.dressing", runSeed, "wicket-counter-laminate");
    for (let i = 0; i < counterPixels.data.length; i += 4) {
      const grain = counterNoise.range(-9, 9);
      const fleck = counterNoise.chance(0.018) ? counterNoise.range(-15, 18) : 0;
      counterPixels.data[i] = Math.max(0, Math.min(255, Math.round(101 + grain + fleck)));
      counterPixels.data[i + 1] = Math.max(0, Math.min(255, Math.round(97 + grain + fleck * 0.8)));
      counterPixels.data[i + 2] = Math.max(0, Math.min(255, Math.round(88 + grain * 0.9 + fleck * 0.7)));
      counterPixels.data[i + 3] = 255;
    }
    counterContext.putImageData(counterPixels, 0, 0);
    counterTexture.update(false);
    const counterMaterial = new StandardMaterial("mat.wicket.counter", scene);
    counterMaterial.diffuseTexture = counterTexture;
    counterMaterial.specularColor = new Color3(0.12, 0.115, 0.1);
    counterMaterial.specularPower = 38;
    const counter = kit.roundedBox(
      "dress.wicket.counter",
      0.34,
      0.065,
      1.16,
      counterMaterial,
      scene,
      root,
      3,
    );
    counter.position = new Vector3(1.34, 1.02, 12.5);
    const counterNosing = kit.box("dress.wicket.counter.nosing", 0.018, 0.024, 1.17, gateMetal, scene, root);
    counterNosing.position = new Vector3(1.17, 0.995, 12.5);
    for (const z of [12.17, 12.83]) {
      const bracket = kit.box("dress.wicket.counter.bracket", 0.22, 0.024, 0.035, gateMetal, scene, root);
      bracket.position = new Vector3(1.34, 0.958, z);
      bracket.rotation.z = -0.31;
    }
    const winMat = new StandardMaterial("mat.wicket.win", scene);
    winMat.diffuseColor = new Color3(0.012, 0.012, 0.014);
    winMat.specularColor = new Color3(0.05, 0.05, 0.05);
    const win = kit.plane("wicket.win", 0.9, 0.75, winMat, scene, root);
    win.position = new Vector3(1.415, 1.52, 12.5);
    win.rotation.y = Math.PI / 2; // faces −x down the corridor
    registry.register("wicket.win", win);
    const shutterMat = new StandardMaterial("mat.wicket.shutter", scene);
    shutterMat.diffuseColor = new Color3(0.07, 0.075, 0.09);
    shutterMat.specularColor = new Color3(0.03, 0.03, 0.03);
    const shutter = kit.box("wicket.shutter", 0.02, 0.78, 0.94, shutterMat, scene, root);
    shutter.position = new Vector3(1.4, 1.52, 12.5);
    // Continuous pressed-steel casing closes the raw gap around the hatch.
    for (const [side, z] of [
      ["north", 11.985],
      ["south", 13.015],
    ] as const) {
      const jamb = kit.roundedBox(
        `dress.wicket.frame.${side}`,
        0.045,
        0.86,
        0.035,
        gateMetal,
        scene,
        root,
        3,
      );
      jamb.position = new Vector3(1.385, 1.52, z);
    }
    for (const [edge, y] of [
      ["head", 1.955],
      ["sill", 1.085],
    ] as const) {
      const rail = kit.roundedBox(
        `dress.wicket.frame.${edge}`,
        0.045,
        0.035,
        1.06,
        gateMetal,
        scene,
        root,
        3,
      );
      rail.position = new Vector3(1.385, y, 12.5);
    }
    for (const sy of [-0.28, -0.14, 0, 0.14, 0.28]) {
      const slat = kit.box(`wicket.shutter.slat.${sy}`, 0.012, 0.035, 0.94, mats.rubber, scene, shutter);
      slat.position = new Vector3(-0.014, sy, 0);
    }
    registry.register("wicket.shutter", shutter);
    const blamp = kit.box("wicket.lamp", 0.12, 0.07, 0.5, gateMetal, scene, root);
    blamp.position = new Vector3(1.37, 2.02, 12.5);
    registry.register("wicket.lamp", blamp);
    const boothLampLens = new StandardMaterial("mat.wicket.lamp.lens", scene);
    boothLampLens.diffuseColor = new Color3(0.09, 0.065, 0.035);
    boothLampLens.specularColor = new Color3(0.08, 0.065, 0.04);
    boothLampLens.emissiveColor = new Color3(0.015, 0.009, 0.003);
    const lens = kit.box("dress.wicket.lamp.lens", 0.008, 0.042, 0.42, boothLampLens, scene, root);
    lens.position = new Vector3(1.305, 2.02, 12.5);
    const bsign = kit.plane("sign.wicket.booth", 1.1, 0.28, mats.sign.get("sign.wicket.booth")!, scene, root);
    bsign.position = new Vector3(1.415, 2.28, 12.5);
    bsign.rotation.y = Math.PI / 2;
    colliders.push(
      kit.collider("wicket.booth.col", 0.4, 2.3, 1.62, new Vector3(1.61, 1.15, 12.5), scene, root),
    );
  }

  // ─── the supply cage — a recessed SUPPLY ISSUE service window in the
  //    east clinic stretch (mouth z 33.8–36.2). Solid lower wall +
  //    counter ledge, a bar grille above it, and a dim stock shelf
  //    inside that reads through the bars. Like the lift lobby's void:
  //    the grille never opens for the player — the mouth is always
  //    sealed — so anomalies animate the grille, not the space. ──────
  {
    const SUP_Z0 = 33.8;
    const SUP_Z1 = 36.2;
    const SUP_ZC = (SUP_Z0 + SUP_Z1) / 2;
    const SUP_D = 1.55; // recess depth
    const sback = C.xHalf + SUP_D; // interior back face x≈3.35
    // header + lintel over the mouth
    const supHeader = kit.box("dress.supply.header", 0.12, 0.5, 2.66, mats.wallPanel, scene, root);
    supHeader.position = new Vector3(C.xHalf, C.height - 0.25, SUP_ZC);
    const supLintel = kit.box("dress.supply.lintel", 0.06, 0.08, 2.68, mats.steel, scene, root);
    supLintel.position = new Vector3(C.xHalf - 0.06, 2.48, SUP_ZC);
    // recess cheeks
    for (const [i, cz] of [SUP_Z0, SUP_Z1].entries()) {
      const cheek = kit.box(`dress.supply.cheek.${i}`, SUP_D + 0.06, 2.5, 0.12, mats.wallPanel, scene, root);
      cheek.position = new Vector3(C.xHalf + SUP_D / 2, 1.25, cz);
    }
    // interior back wall + low recess ceiling + terrazzo continuing in
    const supBack = kit.box("dress.supply.back", 0.1, 2.5, 2.4, mats.wallPanel, scene, root);
    supBack.position = new Vector3(sback + 0.05, 1.25, SUP_ZC);
    const supCeil = kit.box("dress.supply.ceil", SUP_D, 0.08, 2.4, mats.wallPanel, scene, root);
    supCeil.position = new Vector3(C.xHalf + SUP_D / 2, 2.54, SUP_ZC);
    const supFloor = kit.box("dress.supply.floor", SUP_D + 0.04, 0.1, 2.4, mats.concrete, scene, root);
    supFloor.position = new Vector3(C.xHalf + SUP_D / 2, -0.05, SUP_ZC);
    // solid lower wall + counter ledge — the window sill reads as a
    // served hatch, not a doorway
    const sillWall = kit.box("dress.supply.sillwall", 0.1, 0.95, 2.4, mats.wallPanel, scene, root);
    sillWall.position = new Vector3(C.xHalf + 0.03, 0.475, SUP_ZC);
    const ledge = kit.box("dress.supply.ledge", 0.24, 0.05, 2.46, mats.rubber, scene, root);
    ledge.position = new Vector3(C.xHalf - 0.04, 0.98, SUP_ZC);
    // stock shelf inside the cage — three crates registered so the
    // anomalies can strip the shelf
    const shelf = kit.box("dress.supply.shelf", 0.5, 0.06, 2.0, mats.steel, scene, root);
    shelf.position = new Vector3(sback - 0.3, 1.15, SUP_ZC);
    const shelfLow = kit.box("dress.supply.shelf.low", 0.5, 0.06, 2.0, mats.steel, scene, root);
    shelfLow.position = new Vector3(sback - 0.3, 0.55, SUP_ZC);
    const crateMat = new StandardMaterial("mat.supply.crate", scene);
    crateMat.diffuseColor = new Color3(0.32, 0.24, 0.15);
    crateMat.specularColor = new Color3(0.06, 0.06, 0.06);
    for (const [ci, cz, cy, cw] of [
      [0, SUP_Z0 + 0.55, 0.75, 0.5],
      [1, SUP_Z0 + 1.3, 0.75, 0.44],
      [2, SUP_Z0 + 0.9, 1.32, 0.46],
    ] as const) {
      const crate = kit.box(`supply.crate.${ci}`, 0.4, 0.36, cw, crateMat, scene, root);
      crate.position = new Vector3(sback - 0.32, cy, cz);
      registry.register(`supply.crate.${ci}`, crate);
    }
    // The grille stays a registered moving assembly for the supply anomalies.
    // Its repeated fixed slats can still share two local-space batches without
    // losing the assembly transform or changing how the grille slides.
    const grille = new TransformNode("supply.grille", scene);
    grille.parent = root;
    grille.position = new Vector3(C.xHalf - 0.02, 0, SUP_ZC);
    const grilleBars: kit.BoxPart[] = [];
    for (let b = 0; b < 23; b++) {
      grilleBars.push({ x: 0, y: 1.73, z: -1.15 + b * 0.105, w: 0.024, h: 1.5, d: 0.03 });
    }
    const grilleRails: kit.BoxPart[] = [];
    for (const ry of [1.1, 1.73, 2.36]) {
      grilleRails.push({ x: 0, y: ry, z: 0, w: 0.05, h: 0.05, d: 2.34 });
    }
    kit.boxBatch("supply.grille.bars", grilleBars, mats.steel, scene, grille);
    kit.boxBatch("supply.grille.rails", grilleRails, mats.rubber, scene, grille);
    registry.register("supply.grille", grille);
    // mouth stays sealed forever — one collider across the opening
    colliders.push(
      kit.collider("supply.cage.col", 0.5, 2.6, 2.45, new Vector3(C.xHalf + 0.08, 1.3, SUP_ZC), scene, root),
    );
    // amber pilot lamp over the grille + SUPPLY ISSUE plate on the header
    const pilotMat = new StandardMaterial("mat.supply.pilot", scene);
    pilotMat.diffuseColor = new Color3(0.02, 0.02, 0.02);
    pilotMat.specularColor = Color3.Black();
    pilotMat.emissiveColor = new Color3(0.4, 0.28, 0.08);
    const pilot = kit.box("supply.pilot", 0.1, 0.06, 0.16, pilotMat, scene, root);
    pilot.position = new Vector3(C.xHalf - 0.1, 2.62, SUP_ZC - 1.05);
    registry.register("supply.pilot", pilot);
    const ssign = kit.plane("sign.supply", 1.2, 0.26, mats.sign.get("sign.supply")!, scene, root);
    ssign.position = new Vector3(C.xHalf - 0.065, 2.63, SUP_ZC + 0.5);
    ssign.rotation.y = Math.PI / 2;
    registry.register("sign.supply", ssign);
    // caged dome lamp inside the recess — unlit by default, the lit
    // anomalies wake it and pool light across the stock
    const cageLampMat = new StandardMaterial("mat.supply.lamp", scene);
    cageLampMat.diffuseColor = new Color3(0.02, 0.02, 0.02);
    cageLampMat.specularColor = Color3.Black();
    cageLampMat.emissiveColor = new Color3(0.015, 0.015, 0.015);
    const clamp = kit.box("supply.lamp", 0.16, 0.06, 0.16, cageLampMat, scene, root);
    clamp.position = new Vector3(sback - 0.12, 2.32, SUP_ZC);
    registry.register("supply.lamp", clamp);
    // baseline fill inside the cage — a recessed mouth with no interior
    // light reads as a black hole (the bars + stock vanish). Dim, and
    // pushed to the clinic zone's extraLights so zone dim/kill paths
    // carry it like every other fixture.
    const cageFill = new PointLight("supply.cageFill", new Vector3(sback - 0.6, 2.0, SUP_ZC), scene);
    cageFill.diffuse = new Color3(0.9, 0.78, 0.58);
    cageFill.intensity = 0.16;
    cageFill.range = 3.0;
    zones.find((z) => z.name === "clinic")?.extraLights.push(cageFill);
  }

  // ─── the colonnade — structural half-columns hugging both walls at a
  //    steady rhythm (z 16.5 / 33 / 43.5 / 52.5). Real concourses carry
  //    columns; without them the corridor reads as one flat tube. The
  //    columns are registered TransformNodes (col.{e|w}.{i}) so anomaly
  //    classes can delete, add, or scar them; caps/bases/plinths merge
  //    under dress.col.*. Mouth stretches (wicket, washroom, gallery,
  //    staff door, cage, lobby, bay) are all skipped by the z picks. ──
  {
    const COL_ZS = [16.5, 33, 43.5, 52.5];
    const COL_W = 0.6; // z width of the column face
    const COL_D = 0.3; // x protrusion from the wall
    for (const sx of [-1, 1]) {
      for (const [i, cz] of COL_ZS.entries()) {
        const col = new TransformNode(`col.${sx < 0 ? "w" : "e"}.${i}`, scene);
        col.parent = root;
        col.position = new Vector3(sx * (C.xHalf - COL_D / 2), 0, cz);
        // The structural pier breaks from the glazed wall field with a
        // cast-concrete face and a small arris radius. The separate registered
        // parent keeps the whole assembly movable/removable by anomalies.
        const shaft = kit.roundedBox(
          `col.${sx < 0 ? "w" : "e"}.${i}.shaft`,
          COL_D,
          C.height,
          COL_W,
          pierConcrete,
          scene,
          col,
          4,
        );
        shaft.position = new Vector3(0, C.height / 2, 0);
        const wallContact = kit.plane(
          `col.${sx < 0 ? "w" : "e"}.${i}.wallContact`,
          COL_W + 0.4,
          C.height + 0.18,
          mats.contactShadow,
          scene,
          col,
        );
        wallContact.rotation.y = -sx * (Math.PI / 2);
        wallContact.position = new Vector3(sx * 0.089, C.height / 2, 0);
        // darker plinth base + steel cap band — the column reads built,
        // not extruded
        const plinth = kit.box(
          `col.${sx < 0 ? "w" : "e"}.${i}.plinth`,
          COL_D + 0.04,
          0.12,
          COL_W + 0.04,
          structureKick,
          scene,
          col,
        );
        plinth.position = new Vector3(0, 0.06, 0);
        const cap = kit.box(
          `col.${sx < 0 ? "w" : "e"}.${i}.cap`,
          COL_D + 0.02,
          0.2,
          COL_W + 0.02,
          mats.steel,
          scene,
          col,
        );
        cap.position = new Vector3(0, C.height - 0.6, 0);
        registry.register(`col.${sx < 0 ? "w" : "e"}.${i}`, col);
        colliders.push(
          kit.collider(
            `col.${sx < 0 ? "w" : "e"}.${i}.col`,
            COL_D + 0.06,
            C.height,
            COL_W + 0.06,
            new Vector3(sx * (C.xHalf - COL_D / 2), C.height / 2, cz),
            scene,
            root,
          ),
        );
      }
    }
  }

  // Ad lightboxes ride the colonnade's corridor faces — the only flat
  // 0.6m fields the walls guarantee (every wall run's edge carries a
  // seam trim, and mouths/vends fill the rest). Parented to the col
  // node so col.missing takes its ad with the column, correctly.
  // The corridor's third light source after troffers + signage strips.
  for (const [i, [colName, side]] of (
    [
      ["col.w.0", -1],
      ["col.w.1", -1],
      ["col.e.2", 1],
    ] as const
  ).entries()) {
    const colNode = registry.get(colName) as TransformNode;
    const hood = kit.box(`dress.ads.hood.${i}`, 0.08, 0.95, 0.58, mats.steel, scene, colNode);
    hood.position = new Vector3(-side * 0.19, 1.95, 0);
    const face = kit.plane(`ads.face.${i}`, 0.5, 0.82, mats.ads[i]!, scene, colNode);
    face.position = new Vector3(-side * 0.235, 1.95, 0);
    face.rotation.y = (side * Math.PI) / 2;
    registry.register(`ads.face.${i}`, face);
    // shallow rain visor over the frame — stations box their lit frames
    const visor = kit.box(`dress.ads.visor.${i}`, 0.12, 0.03, 0.62, mats.steel, scene, colNode);
    visor.position = new Vector3(-side * 0.2, 2.44, 0);
  }

  // ─── the service layer — access panels, floor vents, junction boxes
  // and their grime streaks surface-mounted on the flat wall fields.
  // Panels/vents register as nodes for anomalies; stains + conduit are
  // static dress.* (static children are allowed to fold). ────────────
  {
    const mkPanel = (id: string, sx: number, pz: number) => {
      const pn = new TransformNode(id, scene);
      pn.parent = root;
      pn.position = new Vector3(sx * (C.xHalf - 0.075), 0, pz);
      // A feathered wall contact beneath the proud powder-coated cover
      // grounds its shallow reveal without enabling costly point-light
      // shadows. Keep it with the registered panel node for anomalies.
      const contact = kit.plane(`${id}.contactShadow`, 0.78, 0.94, mats.contactShadow, scene, pn);
      contact.rotation.y = -sx * (Math.PI / 2);
      contact.position = new Vector3(sx * 0.014, 1.35, 0);
      const face = kit.box(`${id}.face`, 0.03, 0.7, 0.55, mats.servicePanel, scene, pn);
      face.position = new Vector3(0, 1.35, 0);
      const seam = kit.box(`${id}.seam`, 0.034, 0.74, 0.59, mats.rubber, scene, pn);
      seam.position = new Vector3(-sx * 0.005, 1.35, 0);
      seam.scaling.set(0.4, 1, 1);

      // The thin steel reveal and corner screws make this a recessed cover
      // with a retained frame instead of a blank slab glued to the tile.
      kit.boxBatch(
        `dress.svc.panel.frame.${id}`,
        [
          { x: -sx * 0.008, y: 1.35 + 0.37, z: 0, w: 0.014, h: 0.026, d: 0.61 },
          { x: -sx * 0.008, y: 1.35 - 0.37, z: 0, w: 0.014, h: 0.026, d: 0.61 },
          { x: -sx * 0.008, y: 1.35, z: -0.295, w: 0.014, h: 0.72, d: 0.026 },
          { x: -sx * 0.008, y: 1.35, z: 0.295, w: 0.014, h: 0.72, d: 0.026 },
          ...[-1, 1].flatMap((sy) =>
            [-1, 1].map((sz) => ({
              x: -sx * 0.021,
              y: 1.35 + sy * 0.35,
              z: sz * 0.275,
              w: 0.008,
              h: 0.014,
              d: 0.014,
            })),
          ),
        ],
        mats.steel,
        scene,
        pn,
      );

      // A pair of barrel hinges is fixed to the reveal. Strap plates, a
      // shallow ID tag, and a quarter-turn lock ride with the moving leaf so
      // the panel-open anomaly keeps its hardware attached.
      for (const [index, y] of [1.12, 1.58].entries()) {
        const hinge = CreateCylinder(
          `${id}.hinge.${index}`,
          { height: 0.07, diameter: 0.018, tessellation: 12 },
          scene,
        );
        hinge.material = mats.steel;
        hinge.parent = pn;
        hinge.position = new Vector3(-sx * 0.02, y, -0.268);
      }
      const leafHardware = kit.boxBatch(
        `${id}.leafHardware`,
        [
          ...[0.12, 0.23].flatMap((y) =>
            [-1, 1].flatMap((side) => [
              {
                x: -sx * 0.018,
                y: side * y,
                z: -0.23,
                w: 0.008,
                h: 0.055,
                d: 0.024,
              },
              {
                x: -sx * 0.024,
                y: side * y,
                z: -0.23,
                w: 0.004,
                h: 0.008,
                d: 0.008,
              },
            ]),
          ),
          { x: -sx * 0.018, y: 0.275, z: 0.17, w: 0.005, h: 0.045, d: 0.12 },
          { x: -sx * 0.022, y: 0.286, z: 0.17, w: 0.003, h: 0.002, d: 0.07 },
          { x: -sx * 0.022, y: 0.275, z: 0.17, w: 0.003, h: 0.002, d: 0.08 },
          { x: -sx * 0.022, y: 0.264, z: 0.17, w: 0.003, h: 0.002, d: 0.06 },
        ],
        mats.steel,
        scene,
        face,
      );
      leafHardware.name = `${id}.leafHardware`;
      const lock = CreateCylinder(
        `${id}.quarterTurnLock`,
        { height: 0.012, diameter: 0.036, tessellation: 16 },
        scene,
      );
      lock.material = mats.steel;
      lock.parent = face;
      lock.position = new Vector3(-sx * 0.018, 0, 0.17);
      lock.rotation.z = Math.PI / 2;
      const keySlot = kit.box(`${id}.keySlot`, 0.002, 0.014, 0.003, mats.rubber, scene, face);
      keySlot.position = new Vector3(-sx * 0.025, 0, 0.17);
      registry.register(id, pn);
    };
    mkPanel("svc.panel.0", 1, 44.5);
    mkPanel("svc.panel.1", -1, 10.5);
    mkPanel("svc.panel.2", 1, 30.5);
    const mkVent = (id: string, sx: number, pz: number) => {
      const vn = new TransformNode(id, scene);
      vn.parent = root;
      vn.position = new Vector3(sx * (C.xHalf - 0.08), 0, pz);
      kit.boxBatch(
        `${id}.frame`,
        [
          { x: 0, y: 0.345, z: 0, w: 0.04, h: 0.03, d: 0.6 },
          { x: 0, y: 0.655, z: 0, w: 0.04, h: 0.03, d: 0.6 },
          { x: 0, y: 0.5, z: -0.28, w: 0.04, h: 0.34, d: 0.04 },
          { x: 0, y: 0.5, z: 0.28, w: 0.04, h: 0.34, d: 0.04 },
        ],
        mats.steel,
        scene,
        vn,
      );
      const throat = kit.box(`${id}.throat`, 0.008, 0.28, 0.54, mats.rubber, scene, vn);
      throat.position = new Vector3(sx * 0.014, 0.5, 0);
      for (let si = 0; si < 4; si++) {
        const slat = kit.box(`${id}.slat.${si}`, 0.045, 0.05, 0.52, mats.rubber, scene, vn);
        slat.position = new Vector3(-sx * 0.008, 0.4 + si * 0.068, 0);
        slat.rotation.z = sx * 0.23;
        registry.register(`${id}.slat.${si}`, slat);
      }
      const streak = kit.box(`${id}.streak`, 0.012, 0.42, 0.14, mats.grime, scene, vn);
      streak.position = new Vector3(-sx * 0.03, 0.22, 0.18);
      registry.register(id, vn);
    };
    mkVent("svc.vent.0", 1, 37.0);
    mkVent("svc.vent.1", -1, 20.5);
    mkVent("svc.vent.2", 1, 50.5);
    const mkJbox = (id: string, sx: number, pz: number) => {
      const jn = new TransformNode(id, scene);
      jn.parent = root;
      jn.position = new Vector3(sx * (C.xHalf - 0.08), 0, pz);
      const boxm = kit.box(`${id}.body`, 0.1, 0.34, 0.26, mats.steel, scene, jn);
      boxm.position = new Vector3(0, 2.05, 0);
      const lid = kit.box(`${id}.lid`, 0.02, 0.3, 0.22, mats.wallPanel, scene, jn);
      lid.position = new Vector3(-sx * 0.055, 2.05, 0);
      registry.register(`${id}.lid`, lid);
      const stub = kit.box(`${id}.stub`, 0.04, 0.5, 0.04, mats.rubber, scene, jn);
      stub.position = new Vector3(0, 2.45, 0);
      registry.register(id, jn);
    };
    mkJbox("svc.jbox.0", 1, 26.0);
    mkJbox("svc.jbox.1", -1, 44.8);
    mkJbox("svc.jbox.2", 1, 52.0);
    const conduit = kit.box("dress.svc.conduit.w", 0.045, 0.045, 12.0, mats.steel, scene, root);
    // The west access cover feeds into the elevated wiring trunk. A square
    // riser and formed elbow enter the existing trunk run cleanly, with
    // rubber-lined wall saddles at regular serviceable spacing.
    const westRiser = kit.box("dress.svc.conduit.west.riser", 0.045, 0.84, 0.045, mats.steel, scene, root);
    westRiser.position = new Vector3(-C.xHalf + 0.06, 2.14, 10.5);
    const westTrunk = kit.box("dress.svc.conduit.west.trunk", 0.045, 0.045, 9.55, mats.steel, scene, root);
    westTrunk.position = new Vector3(-C.xHalf + 0.06, 2.55, 15.225);
    const westElbow = kit.box("dress.svc.conduit.west.elbow", 0.062, 0.062, 0.062, mats.steel, scene, root);
    westElbow.position = new Vector3(-C.xHalf + 0.06, 2.55, 10.5);
    const westJoint = kit.box("dress.svc.conduit.west.joint", 0.055, 0.055, 0.085, mats.steel, scene, root);
    westJoint.position = new Vector3(-C.xHalf + 0.06, 2.55, 20.0);
    // ─── the platform edge — a barred trackside opening, west z 39.1–40.3.
    // Surface-mounted (frame protrudes ~0.14 into the corridor): no wall
    // splits needed. The black void face + pinprick signal sell the gap.
    {
      const pz = 39.7;
      const px = -C.xHalf;
      const gate = new TransformNode("platform.gate", scene);
      gate.parent = root;
      registry.register("platform.gate", gate);
      // void face — true matte black (no emissive; domePad self-lights)
      const voidMat = new StandardMaterial("mat.platform.void", scene);
      voidMat.diffuseColor = new Color3(0.005, 0.005, 0.006);
      voidMat.specularColor = Color3.Black();
      const pv = kit.box("platform.void", 0.03, 2.45, 1.2, voidMat, scene, gate);
      pv.position = new Vector3(px + 0.055, 1.28, pz);
      registry.register("platform.void", pv);
      // sill + header + posts
      const sill = kit.box("platform.sill", 0.16, 0.1, 1.28, mats.steel, scene, gate);
      sill.position = new Vector3(px + 0.09, 0.05, pz);
      registry.register("platform.sill", sill);
      const phead = kit.box("platform.head", 0.16, 0.1, 1.28, mats.steel, scene, gate);
      phead.position = new Vector3(px + 0.09, 2.5, pz);
      registry.register("platform.head", phead);
      for (const [i, dz] of [-0.64, 0.64].entries()) {
        const post = kit.box(`platform.post.${i}`, 0.14, 2.56, 0.08, mats.steel, scene, gate);
        post.position = new Vector3(px + 0.09, 1.28, pz + dz);
        registry.register(`platform.post.${i}`, post);
      }
      // bars — five verticals across the mouth
      for (let i = 0; i < 5; i++) {
        const bar = CreateCylinder(
          `platform.bar.${i}`,
          { height: 2.32, diameter: 0.036, tessellation: 10 },
          scene,
        );
        bar.material = mats.steel;
        bar.parent = gate;
        bar.position = new Vector3(px + 0.1, 1.28, pz - 0.48 + i * 0.24);
        registry.register(`platform.bar.${i}`, bar);
      }
      // the far red signal — a pinprick inside the dark
      const sigMat = new StandardMaterial("mat.platform.signal", scene);
      sigMat.diffuseColor = Color3.Black();
      sigMat.emissiveColor = new Color3(0.9, 0.1, 0.08);
      const sig = CreateSphere("platform.signal", { diameter: 0.03, segments: 6 }, scene);
      sig.material = sigMat;
      sig.parent = gate;
      sig.position = new Vector3(px + 0.08, 1.38, pz + 0.18);
      registry.register("platform.signal", sig);
    }

    conduit.position = new Vector3(-C.xHalf + 0.06, 2.55, 26.0);
    for (const [index, y] of [1.94, 2.31].entries()) {
      const clip = kit.box(`dress.svc.clip.riser.${index}`, 0.05, 0.035, 0.075, mats.rubber, scene, root);
      clip.position = new Vector3(-C.xHalf + 0.06, y, 10.5);
    }
    for (const [index, z] of [12.25, 15.25, 18.25].entries()) {
      const clip = kit.box(`dress.svc.clip.trunk.${index}`, 0.05, 0.075, 0.035, mats.rubber, scene, root);
      clip.position = new Vector3(-C.xHalf + 0.06, 2.55, z);
    }
    for (let ci = 0; ci < 4; ci++) {
      const clip = kit.box(`dress.svc.clip.${ci}`, 0.05, 0.08, 0.03, mats.rubber, scene, root);
      clip.position = new Vector3(-C.xHalf + 0.06, 2.55, 21.5 + ci * 3);
    }
  }

  // ─── the clock — a double-faced station clock hung on the corridor
  // centerline over the gallery bend. Exit-8 staple: everyone reads the
  // clock, everyone remembers it. Registered parts so anomalies can drop
  // it, stop it, or bleed from it. ───────────────────────────────────
  {
    const clock = new TransformNode("clock.head", scene);
    clock.parent = root;
    clock.position = new Vector3(0, 2.42, 30.0);
    const stem = kit.box("clock.stem", 0.06, 0.42, 0.06, mats.steel, scene, clock);
    stem.position = new Vector3(0, 0.56, 0);
    const housing = kit.box("clock.housing", 0.92, 0.92, 0.14, mats.steel, scene, clock);
    housing.position = new Vector3(0, 0, 0);
    for (const fz of [1, -1]) {
      const face = kit.box(
        `clock.face.${fz > 0 ? "n" : "s"}`,
        0.8,
        0.8,
        0.012,
        mats.trofferLit,
        scene,
        clock,
      );
      face.position = new Vector3(0, 0, fz * 0.076);
      // tick ring — 4 marker stubs per face
      for (let ti = 0; ti < 4; ti++) {
        const tick = kit.box(
          `clock.tick.${fz > 0 ? "n" : "s"}.${ti}`,
          0.03,
          0.08,
          0.014,
          mats.rubber,
          scene,
          clock,
        );
        const a = (ti * Math.PI) / 2;
        tick.position = new Vector3(Math.sin(a) * 0.31, Math.cos(a) * 0.31, fz * 0.082);
        tick.rotation.z = -a;
      }
      const hour = kit.box(`clock.hand.${fz > 0 ? "n" : "s"}.h`, 0.03, 0.2, 0.016, mats.rubber, scene, clock);
      hour.setPivotPoint(new Vector3(0, -0.07, 0));
      hour.position = new Vector3(0, 0.07, fz * 0.088);
      hour.rotation.z = fz * -0.62; // ~10:05 both faces
      const min = kit.box(`clock.hand.${fz > 0 ? "n" : "s"}.m`, 0.02, 0.32, 0.016, mats.rubber, scene, clock);
      min.setPivotPoint(new Vector3(0, -0.13, 0));
      min.position = new Vector3(0, 0.13, fz * 0.088);
      min.rotation.z = fz * -0.42;
    }
    registry.register("clock.head", clock);
  }

  // ─── the departure board — a double-faced split-flap board hung on
  // the centerline at z40 (troffer pairs ride x±0.9, the spine stays
  // clear). It is the corridor's only "live" text — every other sign is
  // print — so anomalies rewrite, kill, tilt, or take the whole board.
  {
    const board = new TransformNode("board.head", scene);
    board.parent = root;
    board.position = new Vector3(0, 2.36, 40.0);
    const bstem = kit.box("board.stem", 0.06, 0.4, 0.06, mats.steel, scene, board);
    bstem.position = new Vector3(0, 0.54, 0);
    const bhousing = kit.box("board.housing", 1.9, 0.52, 0.12, mats.rubber, scene, board);
    bhousing.position = new Vector3(0, 0, 0);
    // one texture + one material drive both faces — the board shows the
    // same departure on each side, so anomaly rewrites hit both at once
    const boardTex = makeBoardFace(scene);
    const boardMat = new StandardMaterial("mat.board.face", scene);
    boardMat.diffuseTexture = boardTex;
    boardMat.emissiveTexture = boardTex;
    boardMat.disableLighting = true;
    for (const fz of [1, -1]) {
      // planes, not boxes — a box's big faces sample this texture
      // mirrored; every other reading surface in the corridor is a
      // plane and reads correctly
      const face = kit.plane(`board.face.${fz > 0 ? "n" : "s"}`, 1.82, 0.44, boardMat, scene, board);
      face.position = new Vector3(0, 0, fz * 0.066);
      // CreatePlane's normal faces -z: the south face needs the π turn
      if (fz > 0) face.rotation.y = Math.PI;
      registry.register(`board.face.${fz > 0 ? "n" : "s"}`, face);
    }
    registry.register("board.head", board);
  }

  // ─── the help point — emergency intercom on the west wall z13.5:
  // orange back box + HELP POINT face plate, dark speaker grille, red
  // call button, amber status dome, handset on its hook. Every part is
  // registered so anomalies can ring, light, tear, or lift it. ───────
  {
    const help = new TransformNode("help.box", scene);
    help.parent = root;
    help.position = new Vector3(C.xHalf - 0.06, 1.52, 45.5);
    help.rotation.y = -Math.PI / 2; // face -x, into the corridor
    const hb = kit.box("help.housing", 0.36, 0.5, 0.1, mats.steel, scene, help);
    hb.position = new Vector3(0, 0, -0.045);
    const helpTex = makeHelpFace(scene);
    const helpFaceMat = new StandardMaterial("mat.help.face", scene);
    helpFaceMat.diffuseTexture = helpTex;
    const hf = kit.box("help.face", 0.3, 0.42, 0.014, helpFaceMat, scene, help);
    hf.position = new Vector3(0, 0.02, 0.008);
    const grille = kit.box("help.grille", 0.16, 0.1, 0.012, mats.rubber, scene, help);
    grille.position = new Vector3(0, 0.1, 0.016);
    const button = kit.box("help.button", 0.06, 0.06, 0.024, mats.cabinetRed, scene, help);
    button.position = new Vector3(0, -0.04, 0.02);
    const lampMat = new StandardMaterial("mat.help.lamp", scene);
    lampMat.diffuseColor = new Color3(0.3, 0.18, 0.05);
    lampMat.emissiveColor = new Color3(0, 0, 0);
    const lamp = CreateSphere("help.lamp", { diameter: 0.05, segments: 8 }, scene);
    lamp.material = lampMat;
    lamp.parent = help;
    lamp.position = new Vector3(0, 0.2, 0.014);
    const handset = kit.box("help.handset", 0.05, 0.2, 0.05, mats.rubber, scene, help);
    handset.position = new Vector3(0.2, -0.02, 0.01);
    registry.register("help.box", help);
    registry.register("help.face", hf);
    registry.register("help.grille", grille);
    registry.register("help.button", button);
    registry.register("help.lamp", lamp);
    registry.register("help.handset", handset);
  }

  // ─── the eye — a CCTV bullet cam on the east wall upper corner z22:
  // a bracket arm out of the tile, a yaw-able head carrying the body,
  // a dark glass lens, and a red recording pin — aimed fixed at the
  // mid-lane floor so its stare is learnable. Every part is registered
  // so anomalies can track, shy away, kill the feed, double it, or
  // point it at the wall. ───
  {
    const cctv = new TransformNode("cctv", scene);
    cctv.parent = root;
    cctv.position = new Vector3(C.xHalf - 0.08, 2.58, 22.0);
    cctv.rotation.y = -Math.PI / 2; // face -x, into the corridor
    const br = kit.box("cctv.bracket", 0.05, 0.05, 0.16, mats.steel, scene, cctv);
    br.position = new Vector3(0, 0.06, 0.05);
    const cctvHead = new TransformNode("cctv.head", scene);
    cctvHead.parent = cctv;
    cctvHead.position = new Vector3(0, -0.03, 0.13);
    cctvHead.rotation.x = 0.42; // fixed down-aim at the mid-lane floor
    const body = kit.box("cctv.body", 0.08, 0.08, 0.18, mats.rubber, scene, cctvHead);
    body.position = new Vector3(0, 0, 0.02);
    const lensMat = new StandardMaterial("mat.cctv.lens", scene);
    lensMat.diffuseColor = new Color3(0.02, 0.02, 0.03);
    lensMat.specularColor = new Color3(0.4, 0.4, 0.45);
    const lens = kit.box("cctv.lens", 0.05, 0.05, 0.012, lensMat, scene, cctvHead);
    lens.position = new Vector3(0, 0, 0.115);
    const ledMat = new StandardMaterial("mat.cctv.led", scene);
    ledMat.diffuseColor = new Color3(0.3, 0.02, 0.02);
    ledMat.emissiveColor = new Color3(0.9, 0.06, 0.05);
    const led = kit.box("cctv.led", 0.014, 0.014, 0.012, ledMat, scene, cctvHead);
    led.position = new Vector3(0.052, 0.045, 0.06);
    registry.register("cctv", cctv);
    registry.register("cctv.head", cctvHead);
    registry.register("cctv.body", body);
    registry.register("cctv.lens", lens);
    registry.register("cctv.led", led);
  }

  // ─── the feed — the corridor's recursion beat. A staff monitor hangs
  // on the east wall a metre below the camera that watches this stretch,
  // tilted down at eye height: bezel box on a short wall bracket, a
  // repainted feed pane inside (tex.feed — the camera's own view with
  // live dots for the walker and the player). Poster recipe for the
  // screen material: dual texture + low specular, emissive ~0.5 reads
  // as a lit CRT against the tile. ───
  {
    const feedMat = new StandardMaterial("mat.feed", scene);
    feedMat.diffuseTexture = tex.feed;
    feedMat.emissiveTexture = tex.feed;
    feedMat.emissiveColor = new Color3(0.5, 0.52, 0.5);
    feedMat.specularColor = new Color3(0.02, 0.02, 0.02);
    feedMat.zOffset = -2;
    const bracket = kit.box("feed.bracket", 0.1, 0.05, 0.05, mats.steel, scene, root);
    bracket.position = new Vector3(C.xHalf - 0.1, 2.02, 21.2);
    const monitor = new TransformNode("feed.monitor", scene);
    monitor.parent = root;
    monitor.position = new Vector3(C.xHalf - 0.16, 1.86, 21.2);
    monitor.rotation.z = -0.24; // top edge back to the wall — face aimed down
    const body2 = kit.box("feed.body", 0.06, 0.42, 0.34, mats.rubber, scene, monitor);
    body2.position = new Vector3(0, 0, 0);
    const screen = kit.plane("feed.screen", 0.3, 0.36, feedMat, scene, monitor);
    screen.position = new Vector3(-0.033, 0, 0);
    screen.rotation.y = Math.PI / 2; // face -x, out over the lane
    // CAM pin on the bezel corner — same red as the camera's recording pin
    const pinMat = new StandardMaterial("mat.feed.pin", scene);
    pinMat.diffuseColor = new Color3(0.25, 0.02, 0.02);
    pinMat.emissiveColor = new Color3(0.75, 0.05, 0.04);
    const pin = kit.box("feed.pin", 0.012, 0.014, 0.014, pinMat, scene, monitor);
    pin.position = new Vector3(-0.032, 0.185, -0.145);
    registry.register("feed.monitor", monitor);
    registry.register("feed.screen", screen);
    registry.register("feed.pin", pin);
  }

  // ─── the underworld — a maintenance well set into the west lane at
  // z31: a raised steel rim frame, a dark pit mouth (the alcove-drain
  // trick — pure darkness inside a frame reads as depth), a bolted
  // cover plate with grip slots, and a rung ladder riding just under
  // the cover where it can never be seen. The corridor's one way down.
  // Cover and ladder are transform-registered so anomalies can slide
  // the cover aside, lean it on the wall, lift the ladder out, or let
  // a glow leak the seam. ───
  {
    const well = new TransformNode("well", scene);
    well.parent = root;
    well.position = new Vector3(-0.85, 0, 31.0);
    // rim: four steel bars, outer 0.9 x 1.5, mouth 0.72 x 1.32, top y≈0.045
    const rimMat = mats.steel;
    const rimN = kit.box("well.rim.n", 0.9, 0.045, 0.09, rimMat, scene, well);
    rimN.position = new Vector3(0, 0.0225, -0.705);
    const rimS = kit.box("well.rim.s", 0.9, 0.045, 0.09, rimMat, scene, well);
    rimS.position = new Vector3(0, 0.0225, 0.705);
    const rimE = kit.box("well.rim.e", 0.09, 0.045, 1.32, rimMat, scene, well);
    rimE.position = new Vector3(0.405, 0.0225, 0);
    const rimW = kit.box("well.rim.w", 0.09, 0.045, 1.32, rimMat, scene, well);
    rimW.position = new Vector3(-0.405, 0.0225, 0);
    // the pit: a near-black slab filling the mouth — reads as a hole
    const pitMat = new StandardMaterial("mat.well.pit", scene);
    pitMat.diffuseColor = new Color3(0.008, 0.009, 0.012);
    pitMat.specularColor = new Color3(0.04, 0.05, 0.06);
    const pit = kit.box("well.pit", 0.74, 0.006, 1.34, pitMat, scene, well);
    pit.position = new Vector3(0, 0.006, 0);
    // the ladder: two rails + three rungs, parked under the cover
    const wellLadder = new TransformNode("well.ladder", scene);
    wellLadder.parent = well;
    wellLadder.position = new Vector3(-0.28, -0.16, 0);
    wellLadder.rotation.z = 0.16; // leaning to the west rail
    for (const rx of [-0.09, 0.09]) {
      const rail = kit.box(
        `well.ladder.rail.${rx < 0 ? "a" : "b"}`,
        0.024,
        0.9,
        0.024,
        mats.steel,
        scene,
        wellLadder,
      );
      rail.position = new Vector3(rx, 0, 0);
    }
    for (let r = 0; r < 3; r++) {
      const rung = kit.box(`well.ladder.rung.${r}`, 0.18, 0.02, 0.03, mats.steel, scene, wellLadder);
      rung.position = new Vector3(0, 0.34 - r * 0.28, 0);
    }
    // the cover: bolted plate, a touch narrower than the mouth so the
    // seam line stays visible; grip slots + corner bolts ride along
    const wellCover = new TransformNode("well.cover", scene);
    wellCover.parent = well;
    wellCover.position = new Vector3(0, 0.052, 0);
    const coverPlate = kit.box("well.cover.plate", 0.68, 0.022, 1.26, rimMat, scene, wellCover);
    coverPlate.position = new Vector3(0, 0, 0);
    for (const gz of [-0.42, 0.42]) {
      const grip = kit.box(
        `well.cover.g.${gz < 0 ? "n" : "s"}`,
        0.09,
        0.024,
        0.03,
        mats.rubber,
        scene,
        wellCover,
      );
      grip.position = new Vector3(0, 0.001, gz);
    }
    for (const [bx, bz] of [
      [-0.29, -0.58],
      [0.29, -0.58],
      [-0.29, 0.58],
      [0.29, 0.58],
    ] as const) {
      const bolt = kit.box(
        `well.cover.b.${bx < 0 ? "w" : "e"}${bz < 0 ? "n" : "s"}`,
        0.035,
        0.026,
        0.035,
        mats.rubber,
        scene,
        wellCover,
      );
      bolt.position = new Vector3(bx, 0.002, bz);
    }
    registry.register("well", well);
    registry.register("well.pit", pit);
    registry.register("well.cover", wellCover);
    registry.register("well.ladder", wellLadder);
  }

  // ─── the moth — one night moth resting on the under-face of the
  // gallery-left troffer z24.5: a dark silhouette against the lit
  // louver, wings held in a shallow V. Baseline ambient — it's simply
  // THERE until an anomaly makes it move, swarm, grow, or vanish.
  // Registered as a node so anomalies can hide, scale, or fly it. ───
  {
    const moth = new TransformNode("moth", scene);
    moth.parent = root;
    moth.position = new Vector3(-0.9, 2.935, 24.5);
    const mothMat = new StandardMaterial("mat.moth", scene);
    mothMat.diffuseColor = new Color3(0.16, 0.13, 0.1);
    mothMat.specularColor = new Color3(0.02, 0.02, 0.02);
    const mb = kit.box("moth.body", 0.012, 0.007, 0.026, mothMat, scene, moth);
    mb.position = new Vector3(0, 0, 0);
    for (const [wx, wtag, wrz] of [
      [-0.014, "l", -0.16],
      [0.014, "r", 0.16],
    ] as const) {
      const wing = kit.box(`moth.wing.${wtag}`, 0.024, 0.003, 0.02, mothMat, scene, moth);
      wing.position = new Vector3(wx, 0.002, 0.001);
      wing.rotation.z = wrz; // shallow resting V
    }
    registry.register("moth", moth);
    registry.register("moth.body", mb);
  }

  // ─── the plenum — a ceiling access panel in the tee grid at z28,
  // between the troffer lanes: a steel rim frame, a dark void plane
  // inside the mouth (the well recipe, overhead), and a removable
  // panel with grip slots. The corridor's one way UP. Panel and void
  // registered so anomalies can slide it ajar, drop it to the floor,
  // hang a cord through, or let a glow leak the seam. ───
  {
    const ceil = new TransformNode("ceil", scene);
    ceil.parent = root;
    ceil.position = new Vector3(0.35, C.height - 0.015, 28.0);
    const rimMat = mats.steel;
    // rim: four bars, outer 0.65 x 0.95, mouth 0.5 x 0.8
    const crN = kit.box("ceil.rim.n", 0.65, 0.03, 0.075, rimMat, scene, ceil);
    crN.position = new Vector3(0, -0.01, -0.44);
    const crS = kit.box("ceil.rim.s", 0.65, 0.03, 0.075, rimMat, scene, ceil);
    crS.position = new Vector3(0, -0.01, 0.44);
    const crE = kit.box("ceil.rim.e", 0.075, 0.03, 0.8, rimMat, scene, ceil);
    crE.position = new Vector3(0.29, -0.01, 0);
    const crW = kit.box("ceil.rim.w", 0.075, 0.03, 0.8, rimMat, scene, ceil);
    crW.position = new Vector3(-0.29, -0.01, 0);
    // the void: near-black plane closing the mouth from above
    const voidMat = new StandardMaterial("mat.ceil.void", scene);
    voidMat.diffuseColor = new Color3(0.008, 0.009, 0.012);
    voidMat.specularColor = new Color3(0.03, 0.04, 0.05);
    const voidPlane = kit.box("ceil.void", 0.52, 0.005, 0.82, voidMat, scene, ceil);
    voidPlane.position = new Vector3(0, 0.005, 0);
    // the panel: sits in the mouth, a touch narrower so the seam reads
    const ceilPanel = new TransformNode("ceil.panel", scene);
    ceilPanel.parent = ceil;
    ceilPanel.position = new Vector3(0, -0.018, 0);
    const plate = kit.box("ceil.panel.plate", 0.47, 0.018, 0.77, rimMat, scene, ceilPanel);
    plate.position = new Vector3(0, 0, 0);
    for (const gz of [-0.22, 0.22]) {
      const grip = kit.box(
        `ceil.panel.g.${gz < 0 ? "n" : "s"}`,
        0.07,
        0.02,
        0.025,
        mats.rubber,
        scene,
        ceilPanel,
      );
      grip.position = new Vector3(0, -0.001, gz);
    }
    registry.register("ceil", ceil);
    registry.register("ceil.void", voidPlane);
    registry.register("ceil.panel", ceilPanel);
  }

  // ─── the pull station — a fire-alarm pull on the east wall at z47,
  // reach height: a red steel box, a face plate on its hinge edge,
  // and the pull lever inside with its knob. The corridor's one red
  // thing that is allowed to be red. Registered so anomalies can pull
  // the lever, swing the face, take the knob, or unbolt the box. ───
  {
    const alarm = new TransformNode("alarm", scene);
    alarm.parent = root;
    alarm.position = new Vector3(C.xHalf - 0.04, 1.5, 47.0);
    const alarmMat = new StandardMaterial("mat.alarm", scene);
    alarmMat.diffuseColor = new Color3(0.5, 0.05, 0.04);
    alarmMat.specularColor = new Color3(0.3, 0.2, 0.2);
    const abox = kit.box("alarm.box", 0.09, 0.15, 0.07, alarmMat, scene, alarm);
    abox.position = new Vector3(0, 0, 0);
    // face plate hinged on its north edge — anomalies swing it open
    const aface = new TransformNode("alarm.face", scene);
    aface.parent = alarm;
    aface.position = new Vector3(-0.046, 0, -0.031);
    const aplate = kit.box("alarm.face.plate", 0.008, 0.13, 0.062, alarmMat, scene, aface);
    aplate.position = new Vector3(0, 0, 0.031);
    // pull lever inside, pivoted at its top, knob on its end
    const alever = kit.box("alarm.lever", 0.014, 0.07, 0.018, mats.rubber, scene, alarm);
    alever.setPivotPoint(new Vector3(0, 0.033, 0));
    alever.position = new Vector3(-0.038, 0.005, 0);
    const aknob = kit.box("alarm.knob", 0.02, 0.026, 0.026, alarmMat, scene, alarm);
    aknob.position = new Vector3(-0.038, -0.032, 0);
    const alPlacardMat = new StandardMaterial("mat.alarm.placard", scene);
    alPlacardMat.diffuseColor = new Color3(0.85, 0.83, 0.78);
    const alPlacard = kit.box("alarm.placard", 0.006, 0.04, 0.09, alPlacardMat, scene, alarm);
    alPlacard.position = new Vector3(-0.045, 0.115, 0);
    registry.register("alarm", alarm);
    registry.register("alarm.face", aface);
    registry.register("alarm.lever", alever);
    registry.register("alarm.knob", aknob);
  }

  // ─── the roach — a dark beetle holding still at the west wall
  // base z36 by the drain channel, glossy enough to catch a troffer
  // line. Floor-level sibling of the moth: a learnable speck whose
  // stillness anomalies can break. ───
  {
    const roach = new TransformNode("roach", scene);
    roach.parent = root;
    roach.position = new Vector3(-1.52, 0.006, 36.0);
    roach.rotation.y = -0.4; // angled off the wall line, mid-amble
    const roachMat = new StandardMaterial("mat.roach", scene);
    roachMat.diffuseColor = new Color3(0.1, 0.06, 0.03);
    roachMat.specularColor = new Color3(0.45, 0.35, 0.25); // wet shell
    const rbody = kit.box("roach.body", 0.035, 0.011, 0.05, roachMat, scene, roach);
    rbody.position = new Vector3(0, 0.006, 0);
    const rhead = kit.box("roach.head", 0.02, 0.008, 0.014, roachMat, scene, roach);
    rhead.position = new Vector3(0, 0.005, 0.03);
    for (const sx of [-1, 1]) {
      const legs = kit.box(`roach.legs.${sx < 0 ? "l" : "r"}`, 0.012, 0.006, 0.044, roachMat, scene, roach);
      legs.position = new Vector3(sx * 0.026, 0.004, 0);
    }
    registry.register("roach", roach);
    registry.register("roach.body", rbody);
  }

  // ─── the niche — a staff rest corner surface-mounted on the east
  // wall z≈5.2: peg rail with a hi-vis jacket, a shelf with a thermos
  // and a lunch parcel, a low stool and the boots under it. The most
  // human square metre in the corridor — somebody works here. ───────
  {
    const nook = new TransformNode("niche", scene);
    nook.parent = root;
    const nx = C.xHalf - 0.1;
    const nRail = kit.box("niche.rail", 0.05, 0.06, 0.62, mats.steel, scene, nook);
    nRail.position = new Vector3(nx, 1.86, 5.2);
    registry.register("niche.rail", nRail);
    for (let pi = 0; pi < 3; pi++) {
      const nPeg = kit.box(`niche.peg.${pi}`, 0.07, 0.03, 0.03, mats.steel, scene, nook);
      nPeg.position = new Vector3(nx - 0.05, 1.83, 5.0 + pi * 0.2);
      registry.register(`niche.peg.${pi}`, nPeg);
    }
    const nJacket = new TransformNode("niche.jacket", scene);
    nJacket.parent = nook;
    // The jacket's hem clears the laminate shelf instead of passing through it.
    nJacket.position = new Vector3(nx - 0.1, 1.72, 5.2);
    const coatWeave = new DynamicTexture("tex.nicheJacket", { width: 512, height: 512 }, scene, false);
    const weaveCtx = coatWeave.getContext() as unknown as CanvasRenderingContext2D;
    weaveCtx.fillStyle = "#a45e34";
    weaveCtx.fillRect(0, 0, 512, 512);
    // Millimetre scale warp/weft variation keeps the work coat fabric-like
    // at arm's length without turning the fluorescent tape into a noisy tell.
    for (let y = 0; y < 512; y += 2) {
      weaveCtx.fillStyle = y % 4 === 0 ? "rgba(221,163,110,0.022)" : "rgba(44,27,19,0.024)";
      weaveCtx.fillRect(0, y, 512, 1);
    }
    for (let x = 0; x < 512; x += 2) {
      weaveCtx.fillStyle = x % 4 === 0 ? "rgba(44,27,19,0.022)" : "rgba(221,163,110,0.02)";
      weaveCtx.fillRect(x, 0, 1, 512);
    }
    for (let i = 0; i < 4200; i++) {
      const x = (i * 73 + i * i * 19) % 512;
      const y = (i * 151 + i * i * 7) % 512;
      weaveCtx.fillStyle = i % 2 === 0 ? "rgba(234,179,121,0.018)" : "rgba(34,22,17,0.018)";
      weaveCtx.fillRect(x, y, 1 + (i % 2), 1);
    }
    coatWeave.update();
    const coatFabric = new StandardMaterial("mat.nicheJacket", scene);
    coatFabric.diffuseTexture = coatWeave;
    coatFabric.diffuseColor = Color3.White();
    coatFabric.specularColor = new Color3(0.055, 0.04, 0.028);
    coatFabric.specularPower = 12;
    coatFabric.backFaceCulling = true;
    const nJbody = makeClothShell(
      "niche.jacket.body",
      [
        { y: -0.28, halfWidth: 0.16 },
        { y: -0.25, halfWidth: 0.17 },
        { y: -0.19, halfWidth: 0.16 },
        { y: -0.13, halfWidth: 0.13 },
        { y: -0.06, halfWidth: 0.12 },
        { y: 0.07, halfWidth: 0.13 },
        { y: 0.15, halfWidth: 0.16 },
        { y: 0.2, halfWidth: 0.18 },
        { y: 0.24, halfWidth: 0.12 },
        { y: 0.28, halfWidth: 0.075 },
      ],
      0.1,
      scene,
      nJacket,
    );
    nJbody.material = coatFabric;
    nJbody.position = new Vector3(0, -0.1, 0);
    for (const sz of [1, -1]) {
      const nSleeve = CreateSphere(
        `niche.jacket.sleeve.${sz > 0 ? "f" : "b"}`,
        { diameter: 1, segments: 16 },
        scene,
      );
      nSleeve.material = coatFabric;
      nSleeve.parent = nJacket;
      nSleeve.scaling.set(0.04, 0.2, 0.0525);
      nSleeve.position = new Vector3(-0.01, -0.13, sz * 0.19);
      nSleeve.rotation.x = -sz * 0.35;
      nSleeve.rotation.z = 0.08;
    }
    const collarMat = new StandardMaterial("mat.nicheJacketCollar", scene);
    collarMat.diffuseColor = new Color3(0.16, 0.075, 0.045);
    collarMat.specularColor = new Color3(0.035, 0.03, 0.025);
    collarMat.specularPower = 8;
    for (const side of [-1, 1] as const) {
      const flap = kit.roundedBox(
        `niche.jacket.collar.${side < 0 ? "l" : "r"}`,
        0.012,
        0.06,
        0.065,
        collarMat,
        scene,
        nJacket,
        3,
      );
      flap.position = new Vector3(-0.056, 0.15, side * 0.035);
      flap.rotation.x = side * 0.22;
    }
    const jacketTape = new PBRMaterial("mat.nicheJacketTape", scene);
    jacketTape.albedoColor = new Color3(0.48, 0.54, 0.14);
    jacketTape.metallic = 0;
    jacketTape.roughness = 0.38;
    jacketTape.clearCoat.isEnabled = true;
    jacketTape.clearCoat.intensity = 0.55;
    jacketTape.clearCoat.roughness = 0.3;
    const nJstripe = kit.roundedBox("niche.jacket.stripe", 0.012, 0.05, 0.28, jacketTape, scene, nJacket, 4);
    nJstripe.position = new Vector3(-0.055, -0.08, 0);
    const zipMat = new StandardMaterial("mat.nicheJacketZip", scene);
    zipMat.diffuseColor = new Color3(0.075, 0.068, 0.055);
    zipMat.specularColor = new Color3(0.16, 0.15, 0.12);
    zipMat.specularPower = 18;
    const zipper = kit.box("niche.jacket.zip", 0.006, 0.25, 0.009, zipMat, scene, nJacket);
    zipper.position = new Vector3(-0.054, -0.1, 0);
    const zipPull = kit.box("niche.jacket.zipPull", 0.008, 0.025, 0.014, mats.steel, scene, nJacket);
    zipPull.position = new Vector3(-0.06, 0.055, 0);
    const pocketMat = new StandardMaterial("mat.nicheJacketPocket", scene);
    pocketMat.diffuseColor = new Color3(0.36, 0.19, 0.105);
    pocketMat.specularColor = new Color3(0.045, 0.032, 0.022);
    pocketMat.specularPower = 10;
    for (const side of [-1, 1]) {
      const pocket = kit.roundedBox(
        `niche.jacket.pocket.${side}`,
        0.01,
        0.06,
        0.08,
        pocketMat,
        scene,
        nJacket,
        3,
      );
      pocket.position = new Vector3(-0.057, -0.21, side * 0.09);
    }
    registry.register("niche.jacket", nJacket);
    const shelfLaminate = new StandardMaterial("mat.nicheShelf", scene);
    const shelfGrain = new DynamicTexture("tex.nicheShelf", { width: 512, height: 128 }, scene, false);
    const shelfCtx = shelfGrain.getContext() as unknown as CanvasRenderingContext2D;
    shelfCtx.fillStyle = "#e4d4b4";
    shelfCtx.fillRect(0, 0, 512, 128);
    for (let y = 4; y < 128; y += 6) {
      const alpha = 0.025 + ((y * 17) % 9) * 0.004;
      shelfCtx.strokeStyle = `rgba(77,58,39,${alpha})`;
      shelfCtx.lineWidth = 1 + (y % 3) * 0.25;
      shelfCtx.beginPath();
      shelfCtx.moveTo(0, y);
      shelfCtx.bezierCurveTo(150, y - 2, 340, y + 2, 512, y - 1);
      shelfCtx.stroke();
    }
    for (let i = 0; i < 320; i++) {
      const x = (i * 73 + i * i * 19) % 512;
      const y = (i * 37 + i * i * 11) % 128;
      shelfCtx.fillStyle = i % 2 ? "rgba(255,248,225,0.05)" : "rgba(64,49,34,0.035)";
      shelfCtx.fillRect(x, y, 1 + (i % 5), 1);
    }
    shelfGrain.update();
    shelfLaminate.diffuseTexture = shelfGrain;
    shelfLaminate.diffuseColor = new Color3(0.3, 0.27, 0.21);
    shelfLaminate.specularColor = new Color3(0.08, 0.075, 0.065);
    shelfLaminate.specularPower = 20;
    const nShelf = kit.box("niche.shelf", 0.24, 0.03, 0.72, shelfLaminate, scene, nook);
    nShelf.position = new Vector3(nx - 0.06, 1.32, 5.2);
    registry.register("niche.shelf", nShelf);
    const bracketMat = new StandardMaterial("mat.nicheShelfBracket", scene);
    bracketMat.diffuseColor = new Color3(0.18, 0.17, 0.15);
    bracketMat.specularColor = new Color3(0.08, 0.075, 0.065);
    bracketMat.specularPower = 24;
    for (const z of [4.96, 5.44]) {
      const wallPlate = kit.box("niche.shelf.wallPlate", 0.025, 0.19, 0.04, bracketMat, scene, nook);
      wallPlate.position = new Vector3(nx - 0.015, 1.2, z);
      const diagonal = kit.box("niche.shelf.brace", 0.3, 0.024, 0.024, bracketMat, scene, nook);
      diagonal.position = new Vector3(nx - 0.12, 1.18, z);
      diagonal.rotation.z = 0.83;
    }
    const thermosSteel = new StandardMaterial("mat.nicheThermos", scene);
    thermosSteel.diffuseColor = new Color3(0.38, 0.37, 0.34);
    thermosSteel.specularColor = new Color3(0.48, 0.46, 0.42);
    thermosSteel.specularPower = 54;
    const nThermos = CreateCylinder(
      "niche.thermos",
      { height: 0.15, diameter: 0.072, tessellation: 24 },
      scene,
    );
    nThermos.material = thermosSteel;
    nThermos.parent = nook;
    nThermos.position = new Vector3(nx - 0.08, 1.425, 5.02);
    registry.register("niche.thermos", nThermos);
    const thermosCap = CreateCylinder(
      "niche.thermos.cap",
      { height: 0.026, diameter: 0.076, tessellation: 24 },
      scene,
    );
    thermosCap.material = bracketMat;
    thermosCap.parent = nook;
    thermosCap.position = new Vector3(nx - 0.08, 1.513, 5.02);
    const paperWrap = new StandardMaterial("mat.nicheLunch", scene);
    paperWrap.diffuseColor = new Color3(0.34, 0.26, 0.17);
    paperWrap.specularColor = new Color3(0.035, 0.03, 0.025);
    paperWrap.specularPower = 6;
    const nLunch = kit.box("niche.lunch", 0.12, 0.07, 0.18, paperWrap, scene, nook);
    nLunch.position = new Vector3(nx - 0.08, 1.37, 5.4);
    nLunch.rotation.y = 0.2;
    const lunchBand = kit.box("niche.lunch.band", 0.125, 0.012, 0.022, bracketMat, scene, nook);
    lunchBand.position = new Vector3(nx - 0.08, 1.37, 5.4);
    lunchBand.rotation.y = 0.2;
    registry.register("niche.lunch", nLunch);
    const nStool = new TransformNode("niche.stool", scene);
    nStool.parent = nook;
    nStool.position = new Vector3(nx - 0.34, 0.24, 5.55);
    const stoolFinish = new StandardMaterial("mat.nicheStool", scene);
    stoolFinish.diffuseColor = new Color3(0.16, 0.15, 0.13);
    stoolFinish.specularColor = new Color3(0.11, 0.105, 0.09);
    stoolFinish.specularPower = 16;
    const stoolSeat = CreateCylinder(
      "niche.stool.seat",
      { height: 0.05, diameterTop: 0.29, diameterBottom: 0.3, tessellation: 24 },
      scene,
    );
    stoolSeat.material = stoolFinish;
    stoolSeat.parent = nStool;
    for (const [lx, lz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ] as const) {
      const nLeg = CreateCylinder(
        `niche.stool.leg.${lx}.${lz}`,
        { height: 0.22, diameter: 0.018, tessellation: 12 },
        scene,
      );
      nLeg.material = bracketMat;
      nLeg.parent = nStool;
      nLeg.position = new Vector3(lx * 0.11, -0.135, lz * 0.11);
    }
    kit.boxBatch(
      "niche.stool.footBraces",
      [
        { x: 0, y: -0.1, z: 0, w: 0.22, h: 0.012, d: 0.012 },
        { x: 0, y: -0.1, z: 0, w: 0.012, h: 0.012, d: 0.22 },
      ],
      bracketMat,
      scene,
      nStool,
    );
    registry.register("niche.stool", nStool);
    colliders.push(
      kit.collider("niche.stool.col", 0.34, 0.5, 0.34, new Vector3(nx - 0.34, 0.24, 5.55), scene, root),
    );
    const bootLeather = new PBRMaterial("mat.nicheBoot.leather", scene);
    bootLeather.albedoColor = new Color3(0.18, 0.13, 0.09);
    bootLeather.metallic = 0;
    bootLeather.roughness = 0.52;
    bootLeather.environmentIntensity = 0.65;
    bootLeather.bumpTexture = tex.concreteBump;
    bootLeather.bumpTexture.level = 0.035;
    const bootSole = new StandardMaterial("mat.nicheBoot.sole", scene);
    bootSole.diffuseColor = new Color3(0.085, 0.07, 0.055);
    bootSole.specularColor = new Color3(0.06, 0.055, 0.05);
    bootSole.specularPower = 12;
    for (let bi = 0; bi < 2; bi++) {
      const nBoot = new TransformNode(`niche.boot.${bi}`, scene);
      nBoot.parent = nook;
      nBoot.position = new Vector3(nx - 0.34 + (bi === 0 ? -0.12 : 0.12), 0, 5.55);
      nBoot.rotation.y = bi === 0 ? -0.07 : 0.09;
      const sole = kit.roundedBox(`niche.boot.${bi}.sole`, 0.225, 0.022, 0.104, bootSole, scene, nBoot, 3);
      sole.position = new Vector3(-0.006, 0.012, 0);
      const heel = kit.roundedBox(`niche.boot.${bi}.heel`, 0.074, 0.04, 0.094, bootSole, scene, nBoot, 2);
      heel.position = new Vector3(0.062, 0.029, 0);
      const nFoot = kit.roundedBox(
        `niche.boot.${bi}.foot`,
        0.205,
        0.064,
        0.098,
        bootLeather,
        scene,
        nBoot,
        3,
      );
      nFoot.position = new Vector3(-0.008, 0.052, 0);
      const nShaft = kit.roundedBox(
        `niche.boot.${bi}.shaft`,
        0.092,
        0.17,
        0.086,
        bootLeather,
        scene,
        nBoot,
        3,
      );
      nShaft.position = new Vector3(0.055, 0.125, 0);
      for (let eyelet = 0; eyelet < 3; eyelet++) {
        for (const side of [-1, 1] as const) {
          const stud = CreateSphere(
            `niche.boot.${bi}.eyelet.${eyelet}.${side}`,
            { diameter: 0.009, segments: 6 },
            scene,
          );
          stud.material = mats.steel;
          stud.parent = nBoot;
          stud.position = new Vector3(0.007, 0.085 + eyelet * 0.034, side * 0.025);
        }
      }
      for (const lace of [-1, 1] as const) {
        const cross = kit.box(`niche.boot.${bi}.lace.${lace}`, 0.006, 0.006, 0.056, bootSole, scene, nBoot);
        cross.position = new Vector3(0.004, 0.117 + lace * 0.012, 0);
        cross.rotation.x = lace * 0.42;
      }
      registry.register(`niche.boot.${bi}`, nBoot);
    }
    registry.register("niche", nook);
  }

  // ─── route decals — three worn painted arrows on the terrazzo's
  // right-lane edge, pointing south to the inspection point. The only
  // floor-level wayfinding; each registers so anomalies can lose one,
  // repoint one, or add one where the sequence never ran.
  {
    const decalTex = makeDecalFace(scene, () => dressRng.draw());
    const decalMat = new StandardMaterial("mat.route.decal", scene);
    decalMat.diffuseTexture = decalTex;
    decalMat.opacityTexture = decalTex;
    // Worn route paint belongs to the terrazzo surface and follows its
    // local fixture illumination.
    decalMat.disableLighting = false;
    decalMat.specularColor = Color3.Black();
    decalMat.backFaceCulling = false;
    decalTex.hasAlpha = true;
    const decalZs = [9, 24, 39];
    for (let i = 0; i < decalZs.length; i++) {
      const d = CreatePlane(
        `route.decal.${i}`,
        { width: 0.42, height: 0.66, sideOrientation: Mesh.DOUBLESIDE },
        scene,
      );
      d.material = decalMat;
      d.parent = root;
      // plane local +y maps to world +z (south) under this rotation
      d.rotation.x = -Math.PI / 2;
      d.rotation.z = Math.PI; // arrow drawn toward +y on the face reads as pointing north; flip so decals point south
      d.position = new Vector3(0.85, 0.012, decalZs[i]!);
      registry.register(`route.decal.${i}`, d);
    }
  }

  // ─── ceiling duct run — galvanized trunk line suspended in the central
  // service lane between the two troffer rows, feeding three down-facing grates.
  // The corridor's air plant made visible; grate meshes register so
  // anomalies can own them (vents.crawl reads through one).
  {
    const ductStart = 5;
    const ductEnd = 51;
    const ductSkin = mats.steel;
    const seamZs: number[] = [];
    for (let nominalZ = 5.6; nominalZ < 50.6; nominalZ += 1.2) {
      let seamZ = nominalZ;
      for (const grateZ of [12, 27, 42]) {
        if (Math.abs(seamZ - grateZ) < 0.48) {
          seamZ = grateZ + (seamZ < grateZ ? -0.58 : 0.58);
        }
      }
      seamZs.push(seamZ);
    }
    // Model the trunk as real 1.2 m sheet-metal sections. The material then
    // repeats at duct scale instead of stretching one galvanized grain over
    // the entire 46 m corridor run. Joint collars cover the narrow end gaps.
    let sectionStart = ductStart;
    let section = 0;
    for (const seamZ of seamZs) {
      const sectionEnd = seamZ - 0.001;
      const length = sectionEnd - sectionStart;
      if (length > 0) {
        const ductIndex = section++;
        const duct = kit.chamferedPrismZ(
          `dress.duct.run.${ductIndex}`,
          ductWidth,
          ductHeight,
          length,
          0.018,
          ductSkin,
          scene,
          root,
          true,
          true,
        );
        duct.position = new Vector3(ductX, ductY, (sectionStart + sectionEnd) / 2);
      }
      sectionStart = seamZ + 0.001;
    }
    if (ductEnd > sectionStart) {
      const duct = kit.chamferedPrismZ(
        `dress.duct.run.${section}`,
        ductWidth,
        ductHeight,
        ductEnd - sectionStart,
        0.018,
        ductSkin,
        scene,
        root,
        true,
        true,
      );
      duct.position = new Vector3(ductX, ductY, (sectionStart + ductEnd) / 2);
    }
    const ductGaskets: kit.BoxPart[] = [];
    const ductFlanges: kit.BoxPart[] = [];
    const ductRivets: kit.BoxPart[] = [];
    for (const sz of seamZs) {
      // A narrow gasket closes the section gap. Folded galvanized cleats on
      // all four sides form the transverse joint; broad dark collars made the
      // duct read like a black segmented box instead of sheet-metal work.
      ductGaskets.push({
        x: ductX,
        y: ductY,
        z: sz,
        w: ductWidth - 0.01,
        h: ductHeight - 0.01,
        d: 0.003,
      });
      ductFlanges.push(
        {
          x: ductX,
          y: ductY + ductHeight / 2,
          z: sz,
          w: ductWidth + 0.02,
          h: 0.018,
          d: 0.026,
        },
        {
          x: ductX,
          y: ductY - ductHeight / 2,
          z: sz,
          w: ductWidth + 0.02,
          h: 0.018,
          d: 0.026,
        },
        {
          x: ductX - ductWidth / 2,
          y: ductY,
          z: sz,
          w: 0.018,
          h: ductHeight - 0.02,
          d: 0.026,
        },
        {
          x: ductX + ductWidth / 2,
          y: ductY,
          z: sz,
          w: 0.018,
          h: ductHeight - 0.02,
          d: 0.026,
        },
      );
      // Captive fasteners flank the seam on both exposed sides of each
      // formed joint, holding the cleats instead of appearing inside a band.
      for (const x of [ductX - ductWidth / 2 - 0.012, ductX + ductWidth / 2 + 0.012]) {
        for (const y of [2.7, 2.86]) {
          ductRivets.push({ x, y, z: sz, w: 0.015, h: 0.024, d: 0.024 });
        }
      }
    }
    kit.boxBatch("dress.duct.gaskets", ductGaskets, mats.rubber, scene, root);
    kit.boxBatch("dress.duct.transverseFlanges", ductFlanges, ductSkin, scene, root);
    const ductFastenerMat = new StandardMaterial("mat.duct.fastener", scene);
    ductFastenerMat.diffuseColor = new Color3(0.46, 0.48, 0.49);
    ductFastenerMat.specularColor = new Color3(0.52, 0.54, 0.55);
    ductFastenerMat.specularPower = 72;
    kit.boxBatch("dress.duct.rivets", ductRivets, ductFastenerMat, scene, root);
    // Pittsburgh-lock folds run continuously along the lower flange and the
    // exposed outer corner, catching a thin highlight at the duct's scale.
    kit.boxBatch(
      "dress.duct.folds",
      [
        {
          x: ductX - ductWidth / 2 + 0.025,
          y: ductY - ductHeight / 2 - 0.007,
          z: 28,
          w: 0.018,
          h: 0.014,
          d: ductEnd - ductStart,
        },
        {
          x: ductX + ductWidth / 2 - 0.025,
          y: ductY - ductHeight / 2 - 0.007,
          z: 28,
          w: 0.018,
          h: 0.014,
          d: ductEnd - ductStart,
        },
        {
          x: ductX + ductWidth / 2 + 0.001,
          y: ductY,
          z: 28,
          w: 0.014,
          h: 0.026,
          d: ductEnd - ductStart,
        },
      ],
      ductSkin,
      scene,
      root,
    );
    // A gasketed service hatch sits flush on the duct underside, visible to
    // the maintenance crew from the floor. Perimeter trim and two catches
    // distinguish the removable panel from a plain duct seam.
    const accessZ = 20.4;
    const access = kit.box("dress.duct.access", 0.32, 0.018, 0.42, ductSkin, scene, root);
    access.position = new Vector3(ductX, ductY - ductHeight / 2 - 0.009, accessZ);
    const accessFrame = kit.boxBatch(
      "dress.duct.access.frame",
      [
        { x: ductX - 0.17, y: ductY - ductHeight / 2 - 0.022, z: accessZ, w: 0.014, h: 0.012, d: 0.46 },
        { x: ductX + 0.17, y: ductY - ductHeight / 2 - 0.022, z: accessZ, w: 0.014, h: 0.012, d: 0.46 },
        { x: ductX, y: ductY - ductHeight / 2 - 0.022, z: accessZ - 0.23, w: 0.34, h: 0.012, d: 0.014 },
        { x: ductX, y: ductY - ductHeight / 2 - 0.022, z: accessZ + 0.23, w: 0.34, h: 0.012, d: 0.014 },
      ],
      ductSkin,
      scene,
      root,
    );
    accessFrame.isPickable = false;
    for (const [index, latchZ] of [accessZ - 0.13, accessZ + 0.13].entries()) {
      const latch = kit.box(`dress.duct.access.latch.${index}`, 0.035, 0.016, 0.045, ductSkin, scene, root);
      latch.position = new Vector3(ductX + 0.12, ductY - ductHeight / 2 - 0.03, latchZ);
    }
    // A galvanized trapeze supports the trunk at regular service intervals.
    // The channel bears against its underside; paired threaded drops terminate
    // in small anchor plates at the raised structural slab, outside the duct walls.
    const ductHangerParts: kit.BoxPart[] = [];
    for (let hz = 6; hz < 50; hz += 2.4) {
      if ([12, 27, 42].some((grateZ) => Math.abs(hz - grateZ) < 0.7)) continue;
      ductHangerParts.push(
        { x: ductX, y: ductY - ductHeight / 2 - 0.0125, z: hz, w: 0.58, h: 0.025, d: 0.045 },
        { x: ductX - 0.25, y: 2.9535, z: hz, w: 0.012, h: 0.667, d: 0.012 },
        { x: ductX + 0.25, y: 2.9535, z: hz, w: 0.012, h: 0.667, d: 0.012 },
        { x: ductX - 0.25, y: C.height + plenumDepth, z: hz, w: 0.07, h: 0.026, d: 0.07 },
        { x: ductX + 0.25, y: C.height + plenumDepth, z: hz, w: 0.07, h: 0.026, d: 0.07 },
      );
    }
    kit.boxBatch("dress.duct.hangers", ductHangerParts, ductSkin, scene, root);
    for (const [gi, gz] of [12, 27, 42].entries()) {
      const gr = kit.box(`duct.grate.${gi}`, 0.3, 0.03, 0.68, ductSkin, scene, root);
      gr.position = new Vector3(ductX, ductY - ductHeight / 2 - 0.015, gz);
      for (let sl = 0; sl < 3; sl++) {
        const slat = kit.box(`duct.grate.${gi}.slat.${sl}`, 0.26, 0.012, 0.08, mats.rubber, scene, root);
        slat.position = new Vector3(ductX, ductY - ductHeight / 2 - 0.028, gz - 0.2 + sl * 0.2);
      }
      registry.register(`duct.grate.${gi}`, gr);
    }
  }

  // Baseboard stock joints align with the 2.4 m plaster/control-joint module.
  // The west run splits around the service-bay mouth; each physical trim
  // length ends at the same vertical construction line as the wall above.
  for (const sx of [-1, 1]) {
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            // split at the supply cage mouth (z 33.8–36.2)
            [WASH_Z1, 33.8],
            [36.2, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      const wallFaceX = C.xHalf - 0.06;
      for (let pieceStart = s0, piece = 0; pieceStart < s1; piece++) {
        const pieceEnd = Math.min(pieceStart + 2.4, s1);
        const joint = pieceEnd < s1 ? 0.002 : 0;
        const length = pieceEnd - pieceStart - joint;
        const centerZ = pieceStart + length / 2;
        const suffix = `${sx}.${i}.${piece}`;
        const base = kit.box(`baseboard.${suffix}`, 0.012, 0.1, length, mats.skirting, scene, root);
        base.position = new Vector3(sx * (wallFaceX - 0.006), 0.05, centerZ);
        const toe = kit.box(`baseboard.toe.${suffix}`, 0.028, 0.018, length, mats.skirting, scene, root);
        toe.position = new Vector3(sx * (wallFaceX - 0.014), 0.009, centerZ);
        pieceStart = pieceEnd;
      }
    });
  }

  // continuous wainscot bumper rail — splits the big wall fields
  // horizontally like a real concourse; runs behind furniture, which
  // occludes the overlap (rail x sits inside cabinet/bench volumes)
  for (const sx of [-1, 1]) {
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            // split at the supply cage mouth (z 33.8–36.2)
            [WASH_Z1, 33.8],
            [36.2, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      const rail = kit.roundedBox(
        `dress.rail.${sx}${i ? ".s" : ""}`,
        0.035,
        0.09,
        s1 - s0,
        mats.steel,
        scene,
        root,
        3,
      );
      rail.position = new Vector3(sx * (C.xHalf - 0.095), 1.04, (s0 + s1) / 2);

      // Crash rails are carried on discrete steel stand-offs, rather than
      // appearing bonded to the tile. Keep every support inside this run so
      // the brackets stop cleanly at doors, service mouths, and recesses.
      const bracketParts: kit.BoxPart[] = [];
      for (let z = s0 + 0.6; z < s1 - 0.25; z += 1.2) {
        bracketParts.push(
          { x: sx * (C.xHalf - 0.07), y: 1.04, z, w: 0.016, h: 0.13, d: 0.11 },
          { x: sx * (C.xHalf - 0.1), y: 1.04, z, w: 0.06, h: 0.024, d: 0.036 },
          { x: sx * (C.xHalf - 0.09), y: 1.04, z, w: 0.014, h: 0.075, d: 0.08 },
        );
        for (const dy of [-0.044, 0.044]) {
          for (const dz of [-0.035, 0.035]) {
            bracketParts.push({
              x: sx * (C.xHalf - 0.083),
              y: 1.04 + dy,
              z: z + dz,
              w: 0.006,
              h: 0.012,
              d: 0.012,
            });
          }
        }
      }
      const brackets = kit.boxBatch(`dress.rail.mounts.${sx}.${i}`, bracketParts, mats.steel, scene, root);
      brackets.isPickable = false;
    });
  }

  // photoluminescent egress markers along the wall bases — green
  // running-man + chevron pointing at the nearest airlock, alternating
  // walls like a real tunnel strip. Registered per marker: a reversed
  // arrow is a ready-made divergence.
  const egressTex = (dir: 1 | -1): DynamicTexture => {
    const t = new DynamicTexture(`tex.egress.${dir}`, { width: 256, height: 96 }, scene, true);
    const c = t.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#1d7a48";
    c.fillRect(0, 0, 256, 96);
    c.strokeStyle = "rgba(235,255,240,0.9)";
    c.lineWidth = 5;
    c.strokeRect(7, 7, 242, 82);
    c.fillStyle = "#eafae9";
    c.strokeStyle = "#eafae9";
    c.lineWidth = 9;
    c.lineCap = "round";
    const mx = dir > 0 ? 84 : 172;
    c.beginPath();
    c.arc(mx, 32, 11, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(mx, 47);
    c.lineTo(mx + dir * 12, 70);
    c.stroke();
    c.beginPath();
    c.moveTo(mx + dir * 12, 70);
    c.lineTo(mx + dir * 28, 90);
    c.moveTo(mx + dir * 12, 70);
    c.lineTo(mx - dir * 8, 88);
    c.moveTo(mx, 51);
    c.lineTo(mx + dir * 20, 62);
    c.moveTo(mx, 51);
    c.lineTo(mx - dir * 12, 66);
    c.stroke();
    const ax = dir > 0 ? 176 : 80;
    c.beginPath();
    c.moveTo(ax - dir * 30, 48);
    c.lineTo(ax + dir * 30, 48);
    c.moveTo(ax + dir * 30, 48);
    c.lineTo(ax + dir * 12, 32);
    c.moveTo(ax + dir * 30, 48);
    c.lineTo(ax + dir * 12, 64);
    c.stroke();
    t.update();
    return t;
  };
  const egressMats = new Map<number, StandardMaterial>();
  for (const dir of [1, -1] as const) {
    const em = new StandardMaterial(`mat.egress.${dir}`, scene);
    const et = egressTex(dir);
    em.diffuseTexture = et;
    em.emissiveTexture = et;
    em.emissiveColor = new Color3(0.58, 0.74, 0.58);
    em.disableLighting = true;
    egressMats.set(dir, em);
  }
  // one continuous strip on the west wall like a real tunnel run —
  // mounted on the records bank face where the cabinets cover the wall
  // (z13–31, face follows the records bank), broken only by the bay mouth.
  // The exposed wall strip stays 80 mm proud of the west wall face.
  // Texture-right is +z (south) on the west wall under rotation.y=-π/2,
  // so dir = +1 draws the arrow south — point at the nearer airlock.
  const egressSpots: [number, number][] = [
    [10, -(C.xHalf - 0.08)],
    [15.5, -(C.xHalf - 0.27)],
    [19, -(C.xHalf - 0.27)],
    [24, -(C.xHalf - 0.27)],
    [30, -(C.xHalf - 0.27)],
    [32.6, -(C.xHalf - 0.08)],
    [36, -(C.xHalf - 0.08)],
    [41, -(C.xHalf - 0.08)],
    [45.5, -(C.xHalf - 0.08)],
    [52, -(C.xHalf - 0.08)],
  ];
  egressSpots.forEach(([ez, ex], i) => {
    const dir = ez < 28 ? -1 : 1; // dir=1 arrows +z (south), -1 arrows -z (north)
    const p = kit.plane(`dress.egress.${i}`, 0.5, 0.19, egressMats.get(dir)!, scene, root);
    p.rotation.y = -Math.PI / 2; // kit.plane faces -z at identity; -π/2 puts the face at +x
    p.position = new Vector3(ex, 0.4, ez);
    registry.register(`dress.egress.${i}`, p);
  });

  // pilaster pair at the service-junction mouth (z≈46) — the corridor's
  // only structural marker before the south airlock
  for (const sx of [-1, 1]) {
    const pil = kit.box(`dress.pilaster.${sx}`, 0.12, C.height, 0.2, mats.steel, scene, root);
    pil.position = new Vector3(sx * (C.xHalf - 0.06), C.height / 2, 45.9);
    // impact corner guard on the traffic-facing edge
    const guard = kit.plane(`dress.pilaster.guard.${sx}`, 0.1, 1.0, hazardBandMaterial(scene), scene, root);
    guard.position = new Vector3(sx * (C.xHalf - 0.06), 0.82, 45.79);
  }

  // steel architrave around each airlock mouth — the frame the sliding
  // door sits inside, seen from the corridor side
  for (const [tag, fz] of [
    ["n", 0.02],
    ["s", 54.98],
  ] as const) {
    for (const fx of [-1.24, 1.24]) {
      const jamb = kit.box(
        `dress.dframe.${tag}.${fx < 0 ? "l" : "r"}`,
        0.07,
        2.72,
        0.06,
        mats.steel,
        scene,
        root,
      );
      jamb.position = new Vector3(fx, 1.34, fz);
    }
    const head = kit.box(`dress.dframe.${tag}.hdr`, 2.56, 0.16, 0.06, mats.steel, scene, root);
    head.position = new Vector3(0, 2.76, fz);
  }

  // Sprinkler branch lines tee off the fire main to two balanced head rows.
  // Each transverse lateral serves both sides at 4.5 m stations; placing the
  // heads outside the troffer lanes keeps the service runs clear of lighting.
  const sprinklerBulbMat = new StandardMaterial("mat.sprinkler.bulb", scene);
  sprinklerBulbMat.diffuseColor = new Color3(0.48, 0.18, 0.035);
  sprinklerBulbMat.specularColor = new Color3(0.35, 0.22, 0.1);
  const sprinklerRows = [-1.7, 1.7] as const;
  for (let i = 0; i < 12; i++) {
    const sz = 3.5 + i * 4.5;
    const tee = CreateCylinder(
      `dress.sprinkler.${i}.tee`,
      { height: 0.12, diameter: 0.13, tessellation: 24 },
      scene,
    );
    tee.material = mats.firePipe;
    tee.parent = root;
    tee.rotation.x = Math.PI / 2;
    tee.position = new Vector3(fireMainX, fireMainY, sz);

    const riser = CreateCylinder(
      `dress.sprinkler.${i}.riser`,
      { height: sprinklerBranchY - fireMainY, diameter: 0.022, tessellation: 16 },
      scene,
    );
    riser.material = mats.firePipe;
    riser.parent = root;
    riser.position = new Vector3(fireMainX, (fireMainY + sprinklerBranchY) / 2, sz);

    const lateral = CreateCylinder(
      `dress.sprinkler.${i}.lateral`,
      { height: fireMainX + Math.abs(sprinklerRows[0]), diameter: 0.025, tessellation: 20 },
      scene,
    );
    lateral.material = mats.firePipe;
    lateral.parent = root;
    lateral.rotation.z = Math.PI / 2;
    lateral.position = new Vector3((fireMainX - Math.abs(sprinklerRows[0])) / 2, sprinklerBranchY, sz);

    for (const sx of sprinklerRows) {
      const lane = sx < 0 ? "w" : "e";
      const takeoff = CreateCylinder(
        `dress.sprinkler.${i}.${lane}.takeoff`,
        { height: sprinklerBranchY - 2.94, diameter: 0.022, tessellation: 20 },
        scene,
      );
      takeoff.material = mats.firePipe;
      takeoff.parent = root;
      takeoff.position = new Vector3(sx, (sprinklerBranchY + 2.94) / 2, sz);

      const escutcheon = CreateCylinder(
        `dress.sprinkler.${i}.${lane}.escutcheon`,
        { height: 0.008, diameter: 0.09, tessellation: 24 },
        scene,
      );
      escutcheon.material = mats.steel;
      escutcheon.parent = root;
      escutcheon.position = new Vector3(sx, C.height - 0.004, sz);

      const stem = CreateCylinder(
        `dress.sprinkler.${i}.${lane}.stem`,
        { height: 0.1, diameter: 0.016, tessellation: 16 },
        scene,
      );
      stem.material = mats.steel;
      stem.parent = root;
      stem.position = new Vector3(sx, 2.91, sz);

      const head = CreateCylinder(
        `dress.sprinkler.${i}.${lane}.head`,
        { height: 0.04, diameter: 0.022, tessellation: 16 },
        scene,
      );
      head.material = mats.steel;
      head.parent = root;
      head.position = new Vector3(sx, 2.88, sz);

      const bulb = CreateSphere(`dress.sprinkler.${i}.${lane}.bulb`, { diameter: 0.012, segments: 8 }, scene);
      bulb.material = sprinklerBulbMat;
      bulb.parent = root;
      bulb.position = new Vector3(sx, 2.845, sz);

      for (const side of [-1, 1]) {
        const arm = CreateCylinder(
          `dress.sprinkler.${i}.${lane}.arm.${side}`,
          { height: 0.03, diameter: 0.004, tessellation: 8 },
          scene,
        );
        arm.material = mats.steel;
        arm.parent = root;
        arm.rotation.x = Math.PI / 2;
        arm.position = new Vector3(sx, 2.845, sz + side * 0.016);
      }

      const deflector = CreateCylinder(
        `dress.sprinkler.${i}.${lane}.deflector`,
        { height: 0.006, diameter: 0.055, tessellation: 24 },
        scene,
      );
      deflector.material = mats.steel;
      deflector.parent = root;
      deflector.position = new Vector3(sx, 2.827, sz);
    }
  }

  // door thresholds — worn brass strip under each airlock door line
  for (const [tz, tag] of [
    [0, "n"],
    [55, "s"],
  ] as const) {
    const th = kit.box(`dress.threshold.${tag}`, C.xHalf * 2 - 0.04, 0.012, 0.1, mats.steel, scene, root);
    th.position = new Vector3(0, 0.008, tz);
  }

  // tactile warning pads — truncated-dome field on the corridor side of
  // each door line, where the guide strip ends
  for (const [pz, tag] of [
    [0.62, "n"],
    [54.38, "s"],
  ] as const) {
    const pad = kit.plane(`dress.tactile.${tag}`, 3.0, 0.46, mats.domePad, scene, root);
    pad.position = new Vector3(0, 0.006, pz);
    pad.rotation.x = Math.PI / 2;
  }

  // fire-alarm call points — the small red boxes every institutional
  // corridor hangs at shoulder height
  for (const [sx, pz] of [
    [-1, 43.4],
    [1, 8.5],
    [1, 48.6],
  ] as const) {
    const cp = kit.box(`dress.callpoint.${pz}`, 0.05, 0.14, 0.1, mats.cabinetRed, scene, root);
    cp.position = new Vector3(sx * (C.xHalf - 0.05), 1.38, pz);
    const tab = kit.box(`dress.callpoint.${pz}.tab`, 0.012, 0.06, 0.05, mats.trofferLit, scene, root);
    tab.position = new Vector3(sx * (C.xHalf - 0.082), 1.38, pz);
  }

  // emergency light units — twin-lamp boxes high on the walls, always
  // a dead warm glass (the corridor runs on the troffers)
  for (const [sx, pz] of [
    [-1, 7.5],
    [-1, 33.2],
    [1, 50.0],
  ] as const) {
    const el = kit.box(`dress.emlight.${pz}`, 0.07, 0.11, 0.3, mats.steel, scene, root);
    el.position = new Vector3(sx * (C.xHalf - 0.05), 2.62, pz);
    for (const dz of [-0.09, 0.09]) {
      // dress.emlamp (no dot after eml) — dress.emlight. is a merge prefix;
      // anomalies swap these lamp materials so they must stay live meshes
      const lamp = kit.box(
        `dress.emlamp.${pz}.lamp${dz < 0 ? "a" : "b"}`,
        0.04,
        0.06,
        0.06,
        mats.trofferDim,
        scene,
        root,
      );
      lamp.position = new Vector3(sx * (C.xHalf - 0.09), 2.62, pz + dz);
      // anomalies address the lamps (a dead feed wakes them)
      registry.register(lamp.name, lamp);
    }
  }

  // wall-mounted fire extinguisher on the clinic stretch — red cylinder
  // on a steel bracket under a FIRE plaque; joins the safety-fixture
  // family (call points, hose cabinet, aid point) on the last thin run
  {
    const ex = CreateCylinder("dress.ext.body", { height: 0.46, diameter: 0.13, tessellation: 12 }, scene);
    ex.material = mats.cabinetRed;
    ex.position = new Vector3(-(C.xHalf - 0.14), 0.82, 42.4);
    ex.parent = root;
    registry.register("dress.ext.body", ex);
    const bracket = kit.box("dress.ext.bracket", 0.05, 0.1, 0.16, mats.steel, scene, root);
    bracket.position = new Vector3(-(C.xHalf - 0.07), 1.02, 42.4);
    const exValve = kit.box("dress.ext.valve", 0.05, 0.05, 0.05, mats.steel, scene, root);
    exValve.position = new Vector3(-(C.xHalf - 0.14), 1.08, 42.4);
    const exNozzle = kit.box("dress.ext.nozzle", 0.02, 0.16, 0.03, mats.rubber, scene, root);
    exNozzle.position = new Vector3(-(C.xHalf - 0.14), 1.02, 42.49);
    const fireTex = new DynamicTexture("tex.extsign", { width: 128, height: 96 }, scene, true);
    {
      const c = fireTex.getContext() as unknown as CanvasRenderingContext2D;
      c.fillStyle = "#8e2020";
      c.fillRect(0, 0, 128, 96);
      c.fillStyle = "#e8e2d5";
      c.font = "bold 36px sans-serif";
      c.textAlign = "center";
      c.fillText("FIRE", 64, 58);
      fireTex.update();
    }
    const fireMat = new StandardMaterial("mat.extsign", scene);
    fireMat.diffuseTexture = fireTex;
    fireMat.emissiveTexture = fireTex;
    fireMat.emissiveColor = new Color3(0.5, 0.5, 0.48);
    fireMat.opacityTexture = fireTex;
    fireMat.disableLighting = false;
    const exSign = kit.plane("dress.ext.sign", 0.22, 0.16, fireMat, scene, root);
    exSign.position = new Vector3(-(C.xHalf - 0.02), 1.85, 42.4);
    exSign.rotation.y = Math.PI / 2;
  }

  // maintenance access hatches — recessed steel panels flush with the
  // wall skin, with a quarter-turn keyhole slot
  for (const [sx, pz] of [
    [-1, 2.6],
    [1, 34.4],
    [-1, 51.4],
  ] as const) {
    const h = kit.box(`dress.hatch.${pz}`, 0.03, 0.72, 0.52, mats.steel, scene, root);
    h.position = new Vector3(sx * (C.xHalf - 0.025), 1.3, pz);
    const slot = kit.box(`dress.hatch.${pz}.slot`, 0.014, 0.05, 0.014, mats.rubber, scene, root);
    slot.position = new Vector3(sx * (C.xHalf - 0.045), 1.3, pz + 0.18);
  }

  // damp staining — dark washes bleeding down from the ceiling line in
  // the oldest stretches of the route
  for (const [sx, pz, w] of [
    [-1, 10.4, 0.9],
    [1, 46.2, 0.9],
    [-1, 41.5, 0.7],
  ] as const) {
    const st = kit.plane(`dress.stain.${pz}`, w, 1.5, mats.wallWear, scene, root);
    st.position = new Vector3(sx * (C.xHalf - 0.065), 1.9, pz);
    st.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  // wall-mounted route directory on the quiet stretch past the notices
  const dir = kit.wallSign("sign.directory", mats, scene, root, registry, 1.3, 0.34);
  dir.position = new Vector3(C.xHalf - 0.06, 1.86, 10.9);
  dir.rotation.y = Math.PI / 2;

  // lit green evacuation-route sign high on the west wall, pointing the
  // way to the south inspection point — the only green on the route
  const exitRoute = kit.wallSign("sign.exitroute", mats, scene, root, registry, 0.7, 0.24);
  exitRoute.position = new Vector3(-C.xHalf + 0.06, 2.1, 53.2);
  exitRoute.rotation.y = -Math.PI / 2;

  // PA horns — wall-mounted flared speakers high at each end of the run
  for (const [sx, pz, dirZ] of [
    [1, 12.2, 1],
    [-1, 40.5, -1],
  ] as const) {
    const base = kit.box(`pa.horn.${pz}`, 0.06, 0.16, 0.14, mats.steel, scene, root);
    base.position = new Vector3(sx * (C.xHalf - 0.05), 2.5, pz);
    const horn = CreateCylinder(
      `dress.pahorn.${pz}.cone`,
      { height: 0.18, diameterTop: 0.17, diameterBottom: 0.05, tessellation: 12 },
      scene,
    );
    horn.material = mats.rubber;
    horn.position = new Vector3(sx * (C.xHalf - 0.05), 2.5, pz + dirZ * 0.12);
    horn.rotation.x = dirZ > 0 ? Math.PI / 2 : -Math.PI / 2;
    registry.register(`pa.horn.${pz}`, base);
  }

  // caution A-frame — the folding wet-floor sign left out mid-route
  const cautionMat = new StandardMaterial("mat.caution", scene);
  cautionMat.diffuseColor = new Color3(0.72, 0.5, 0.08);
  // Safety-yellow molded plastic reflects the ceiling fixtures; it is not a
  // light source. The previous emissive value made the sign glow at range and
  // compete with the actual anomaly cues.
  cautionMat.emissiveColor = new Color3(0.008, 0.006, 0.0015);
  cautionMat.specularColor = new Color3(0.14, 0.13, 0.1);
  const caution = new TransformNode("dress.caution", scene);
  caution.parent = root;
  caution.position = new Vector3(0.95, 0, 30.8);
  groundContact("dress.caution.contact", 0, 0, 0.48, 0.46, caution);

  // service-corner vignette at the junction end of the east wall — a
  // low pallet of spare panels + a leaning pole; floor dressing only
  groundContact("dress.pallet.contact", C.xHalf - 0.5, 53.65, 0.82, 0.92);
  for (let i = 0; i < 4; i++) {
    const slab = kit.box(`dress.pallet.slab.${i}`, 0.52, 0.035, 0.44, mats.wallPanel, scene, root);
    slab.position = new Vector3(C.xHalf - 0.5, 0.035 + i * 0.037, 53.4);
    slab.rotation.y = i % 2 ? 0.05 : -0.04;
  }
  const pole = kit.box("dress.pole", 0.025, 1.7, 0.025, mats.steel, scene, root);
  pole.position = new Vector3(C.xHalf - 0.2, 0.85, 53.95);
  pole.rotation.z = -0.3; // top rests against the wall face
  const mopHead = kit.box("dress.mophead", 0.09, 0.12, 0.05, mats.rubber, scene, root);
  mopHead.position = new Vector3(C.xHalf - 0.44, 0.06, 53.95);
  caution.rotation.y = 0.22;
  for (const lean of [-1, 1]) {
    const panel = kit.box(`dress.caution.panel${lean < 0 ? "a" : "b"}`, 0.36, 0.54, 0.018, cautionMat, scene);
    panel.parent = caution;
    panel.position = new Vector3(0, 0.27, lean * 0.088);
    panel.rotation.x = -lean * 0.32;
    const labelMat = cautionLabelMaterial(scene);
    for (const face of [-1, 1]) {
      // Keep the textured label outside the static dressing merge group;
      // its parent sign panels have different face orientation.
      const label = kit.plane(
        `sign.caution.label${lean < 0 ? "a" : "b"}.${face}`,
        0.29,
        0.22,
        labelMat,
        scene,
      );
      label.parent = panel;
      label.position = new Vector3(0, -0.015, face * 0.01);
      label.rotation.y = face < 0 ? Math.PI : 0;
    }
    const band = kit.box(`dress.caution.band${lean < 0 ? "a" : "b"}`, 0.28, 0.09, 0.012, mats.rubber, scene);
    band.parent = panel;
    band.position = new Vector3(0, 0.1, lean * 0.018);
  }
  const hinge = kit.box("dress.caution.hinge", 0.38, 0.05, 0.05, mats.rubber, scene);
  hinge.parent = caution;
  hinge.position = new Vector3(0, 0.56, 0);

  // scuff wear — dark shoe-sheen marks ground into the terrazzo at the
  // two places everyone stands: inside each airlock door and at the
  // commit stripes
  const scuffSpots: [number, number, number][] = [
    [0.5, 0.9, 0.3],
    [-0.6, 1.1, -0.25],
    [0.4, 56.2, -0.2],
    [-0.5, 57.5, 0.35],
    [0.7, 54.2, 0.15],
    [-0.4, 0.6, -0.3],
  ];
  scuffSpots.forEach(([sx, sz, sr], i) => {
    const sc = kit.plane(`dress.scuff.${i}`, 0.9, 0.35, mats.grime, scene, root);
    sc.position = new Vector3(sx, 0.014, sz);
    sc.rotation.x = Math.PI / 2; // face up
    sc.rotation.z = sr;
  });

  // vending unit — the sparse right-wall stretch z 34–46 after the
  // gallery. Registered as one node so it can anchor anomalies later.
  const vend = new TransformNode("prop.vending", scene);
  vend.parent = root;
  vend.position = new Vector3(C.xHalf - 0.36, 0, 41.5);
  const vendContact = kit.plane("prop.vend.contactShadow", 0.9, 1.28, mats.contactShadow, scene, vend);
  vendContact.rotation.x = -Math.PI / 2;
  vendContact.position = new Vector3(0.06, 0.007, 0);
  const vendBody = kit.roundedBox("prop.vend.body", 0.52, 1.92, 0.95, mats.steel, scene, vend);
  vendBody.position = new Vector3(0.06, 0.96, 0);
  const vendTex = makeVendingFace(scene);
  const vendMat = new StandardMaterial("mat.vendingFace", scene);
  vendMat.diffuseTexture = vendTex;
  vendMat.emissiveTexture = vendTex;
  vendMat.emissiveColor = new Color3(0.45, 0.45, 0.45);
  vendMat.specularColor = new Color3(0.12, 0.12, 0.12);
  const vendFace = kit.plane("prop.vend.face", 0.72, 1.62, vendMat, scene, vend);
  vendFace.position = new Vector3(-0.205, 1.02, -0.06);
  vendFace.rotation.y = Math.PI / 2; // front face toward corridor (−x)
  const vendCoin = kit.box("prop.vend.coin", 0.06, 0.5, 0.18, mats.rubber, scene, vend);
  vendCoin.position = new Vector3(-0.22, 1.15, 0.34);
  const vendSlot = kit.box("prop.vend.slot", 0.065, 0.025, 0.07, mats.steel, scene, vend);
  vendSlot.position = new Vector3(-0.225, 1.22, 0.34);
  const vendKick = kit.box("prop.vend.kick", 0.54, 0.12, 0.93, mats.rubber, scene, vend);
  vendKick.position = new Vector3(0.06, 0.06, 0);
  registry.register("prop.vending", vend);
  colliders.push(
    kit.collider("prop.vend.col", 0.7, 1.95, 1.0, new Vector3(C.xHalf - 0.36, 0.98, 41.5), scene, root),
  );

  // ─── services + wear dressing ────────────────────────────────────
  // Cable tray + conduit along both ceiling edges, strap hangers,
  // junction boxes, floor expansion seams, drain grates, vent grime.
  // Baseline-fixed: these never change between loops — if they do, it's
  // an anomaly, and none registers on them.
  const cableJacket = new StandardMaterial("mat.trayCable", scene);
  cableJacket.diffuseColor = new Color3(0.085, 0.09, 0.095);
  cableJacket.specularColor = new Color3(0.12, 0.12, 0.12);
  cableJacket.specularPower = 48;
  const cableTrayFinish = mats.steel.clone("mat.tray.galvanized");
  cableTrayFinish.albedoTexture = null;
  cableTrayFinish.metallicTexture = null;
  cableTrayFinish.bumpTexture = null;
  cableTrayFinish.albedoColor = new Color3(0.62, 0.63, 0.64);
  cableTrayFinish.metallic = 0.08;
  cableTrayFinish.roughness = 0.84;
  cableTrayFinish.environmentIntensity = 0.4;
  for (const sx of [-1, 1]) {
    // west tray + conduit gap at the bay mouth — the services branch
    // into the bay instead of floating across the opening
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            [WASH_Z1, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      const trayLength = s1 - s0;
      const trayMid = (s0 + s1) / 2;
      const trayY = C.height + 0.22;
      const trayParts: kit.BoxPart[] = [
        { x: -0.054, y: 0, z: 0, w: 0.012, h: 0.07, d: trayLength },
        { x: 0.054, y: 0, z: 0, w: 0.012, h: 0.07, d: trayLength },
      ];
      const supportParts: kit.BoxPart[] = [];
      // Removable covers keep the cable bundles out of view from the public
      // corridor. Stock-length lids leave a fine service joint every 1.2 m,
      // replacing the dark open channel that read like a ceiling cutout.
      for (let coverStart = s0; coverStart < s1; coverStart += 1.2) {
        const coverEnd = Math.min(s1, coverStart + 1.2);
        const coverLength = coverEnd - coverStart - (coverEnd < s1 ? 0.008 : 0);
        trayParts.push({
          x: 0,
          y: 0.041,
          z: (coverStart + coverEnd) / 2 - trayMid,
          w: 0.12,
          h: 0.012,
          d: coverLength,
        });
      }
      // Galvanized ladder rungs sit in the tray bottom at a 300 mm pitch;
      // the open centre separates cable routes and leaves the channel
      // visibly distinct from the adjacent round conduit.
      for (let rungZ = s0 + 0.15; rungZ < s1 - 0.05; rungZ += 0.3) {
        trayParts.push({ x: 0, y: -0.029, z: rungZ - trayMid, w: 0.096, h: 0.012, d: 0.02 });
      }
      // Shallow trapeze supports: a formed channel carries the tray bottom,
      // with threaded drop rods, ceiling anchor plates, and lock nuts at
      // 1.5 m centres. The rods stay outside the tray sides so the cable
      // path remains unobstructed.
      const supportPositions: number[] = [];
      for (let supportZ = s0 + 0.6; supportZ < s1 - 0.6; supportZ += 1.5) {
        supportPositions.push(supportZ);
      }
      const endSupport = s1 - 0.6;
      if (s1 - s0 <= 1.2) supportPositions.push((s0 + s1) / 2);
      else if (
        !supportPositions.length ||
        endSupport - supportPositions[supportPositions.length - 1]! > 0.75
      ) {
        supportPositions.push(endSupport);
      }
      for (const supportZ of supportPositions) {
        const localZ = supportZ - trayMid;
        supportParts.push({ x: 0, y: -0.047, z: localZ, w: 0.16, h: 0.024, d: 0.045 });
        for (const rx of [-0.075, 0.075]) {
          supportParts.push(
            { x: rx, y: 0.022, z: localZ, w: 0.008, h: 0.15, d: 0.008 },
            { x: rx, y: 0.086, z: localZ, w: 0.034, h: 0.014, d: 0.04 },
            { x: rx, y: -0.048, z: localZ, w: 0.018, h: 0.012, d: 0.018 },
          );
        }
      }
      const tray = kit.boxBatch(`dress.tray.${sx}${i ? ".s" : ""}`, trayParts, cableTrayFinish, scene, root);
      const trayX = sx * (C.xHalf - 0.28);
      tray.position = new Vector3(trayX, trayY, trayMid);
      const supports = kit.boxBatch(
        `dress.trap.${sx}${i ? ".s" : ""}`,
        supportParts,
        mats.steel,
        scene,
        root,
      );
      supports.position = new Vector3(trayX, trayY, trayMid);
      // Four small-jacket power/data cables follow each stock tray span and
      // sit on the ladder rungs, leaving the side rails exposed.
      for (let cableIndex = 0; cableIndex < 4; cableIndex++) {
        const offset = (cableIndex - 1.5) * 0.019;
        const cable = CreateCylinder(
          `dress.tray.cable.${sx}.${i}.${cableIndex}`,
          { height: s1 - s0, diameter: 0.014, tessellation: 12 },
          scene,
        );
        cable.material = cableJacket;
        cable.parent = root;
        cable.rotation.x = Math.PI / 2;
        cable.position = new Vector3(trayX + offset, trayY - 0.105, trayMid);
      }
      const conduit = CreateCylinder(
        `dress.conduit.${sx}${i ? ".s" : ""}`,
        { height: s1 - s0, diameter: 0.038, tessellation: 16 },
        scene,
      );
      conduit.material = mats.steel;
      conduit.parent = root;
      conduit.rotation.x = Math.PI / 2;
      conduit.position = new Vector3(sx * (C.xHalf - 0.12), trayY, (s0 + s1) / 2);
    });
  }
  // Wall junction boxes with EMT risers connected into the overhead conduit.
  const jboxSpots: [number, number][] = [
    [-1, 7],
    [1, 11],
    [-1, 16],
    [-1, 25],
    [1, 36],
    [-1, 43],
    [1, 47],
    [-1, 52],
  ];
  jboxSpots.forEach(([sx, jz], i) => {
    const jb = kit.box(`dress.jbox.${i}`, 0.09, 0.22, 0.3, mats.steel, scene, root);
    jb.position = new Vector3(sx * (C.xHalf - 0.1), 2.15, jz);
    const cover = kit.box(`dress.jbox.cover.${i}`, 0.008, 0.19, 0.266, mats.steel, scene, root);
    cover.position = new Vector3(sx * (C.xHalf - 0.1) - sx * 0.05, 2.15, jz);
    // Small perimeter fixings make the cover read as a separate service part.
    for (const dy of [-0.076, 0.076]) {
      for (const dz of [-0.112, 0.112]) {
        const screw = CreateCylinder(
          `dress.jbox.screw.${i}.${dy}.${dz}`,
          { height: 0.006, diameter: 0.012, tessellation: 8 },
          scene,
        );
        screw.material = mats.steel;
        screw.parent = root;
        screw.rotation.z = Math.PI / 2;
        screw.position = new Vector3(sx * (C.xHalf - 0.1) - sx * 0.056, 2.15 + dy, jz + dz);
      }
    }
    const serviceX = sx * (C.xHalf - 0.12);
    const riser = CreateCylinder(
      `dress.jstub.${i}`,
      { height: 0.96, diameter: 0.026, tessellation: 16 },
      scene,
    );
    riser.material = mats.steel;
    riser.parent = root;
    riser.position = new Vector3(serviceX, 2.74, jz);
    // A short enlarged barrel marks the tee where the riser joins the
    // longitudinal conduit above it.
    const tee = CreateCylinder(
      `dress.jstub.tee.${i}`,
      { height: 0.1, diameter: 0.048, tessellation: 16 },
      scene,
    );
    tee.material = mats.steel;
    tee.parent = root;
    tee.rotation.x = Math.PI / 2;
    tee.position = new Vector3(serviceX, C.height + 0.22, jz);
  });
  // Narrow, flush elastomer joints in the terrazzo. Stop each joint at the
  // trench-drain frame instead of laying a raised strip over the grating.
  for (let z = 6; z < C.z1; z += 6) {
    const westWidth = Math.max(0, drainX - drainHalfWidth - (-C.xHalf + 0.06));
    if (westWidth > 0.01) {
      const west = kit.box(`dress.seam.${z}.w`, westWidth, 0.002, 0.008, mats.rubber, scene, root);
      west.position = new Vector3(-C.xHalf + 0.06 + westWidth / 2, 0.001, z);
    }
    const eastStart = drainX + drainHalfWidth;
    const eastWidth = C.xHalf - 0.06 - eastStart;
    const east = kit.box(`dress.seam.${z}.e`, eastWidth, 0.002, 0.008, mats.rubber, scene, root);
    east.position = new Vector3(eastStart + eastWidth / 2, 0.001, z);
  }
  // drain grates at the floor edges
  const drainSpots: [number, number][] = [
    [-1, 2.6],
    [1, 2.6],
    [-1, 27],
    [1, 41],
    [-1, 53],
    [1, 53],
  ];
  drainSpots.forEach(([sx, dz]) => {
    const dg = kit.box(`dress.drain.${sx}.${dz}`, 0.3, 0.016, 0.5, mats.steel, scene, root);
    dg.position = new Vector3(sx * (C.xHalf - 0.28), 0.008, dz);
  });
  // damp spread around the south drain — what the drain is there for
  const puddleSegments = 24;
  const puddleRings = [0.34, 0.68, 1];
  const puddlePositions = [0, 0.0034, 0];
  const puddleUvs = [0.5, 0.5];
  const puddleIndices: number[] = [];
  const puddleRadius = (angle: number): number =>
    0.94 +
    0.07 * Math.sin(angle * 3 + 0.4) +
    0.04 * Math.sin(angle * 7 - 1.2) +
    0.025 * Math.sin(angle * 11 + 0.7);
  for (let ring = 0; ring < puddleRings.length; ring++) {
    const radius = puddleRings[ring]!;
    for (let segment = 0; segment < puddleSegments; segment++) {
      const angle = (segment / puddleSegments) * Math.PI * 2;
      const edge = puddleRadius(angle);
      const x = Math.cos(angle) * radius * edge;
      const z = Math.sin(angle) * radius * edge;
      const ripple = Math.sin(angle * 4 + radius * 3) * radius * 0.00035;
      puddlePositions.push(x * 0.475, 0.0034 + (1 - radius) * 0.0008 + ripple, z * 0.35);
      puddleUvs.push(0.5 + x * 0.5, 0.5 + z * 0.5);
    }
  }
  for (let segment = 0; segment < puddleSegments; segment++) {
    const current = 1 + segment;
    const next = 1 + ((segment + 1) % puddleSegments);
    puddleIndices.push(0, next, current);
  }
  for (let ring = 0; ring < puddleRings.length - 1; ring++) {
    const inner = 1 + ring * puddleSegments;
    const outer = inner + puddleSegments;
    for (let segment = 0; segment < puddleSegments; segment++) {
      const current = segment;
      const next = (segment + 1) % puddleSegments;
      const ic = inner + current;
      const inn = inner + next;
      const oc = outer + current;
      const on = outer + next;
      puddleIndices.push(ic, on, oc, ic, inn, on);
    }
  }
  const puddleNormals: number[] = [];
  VertexData.ComputeNormals(puddlePositions, puddleIndices, puddleNormals);
  const puddle = new Mesh("dress.puddle.0", scene);
  const puddleData = new VertexData();
  puddleData.positions = puddlePositions;
  puddleData.indices = puddleIndices;
  puddleData.normals = puddleNormals;
  puddleData.uvs = puddleUvs;
  puddleData.applyToMesh(puddle, false);
  puddle.material = mats.puddle;
  puddle.parent = root;
  puddle.position = new Vector3(1.35, 0, 52.6);

  // Fire standpipe — the red main follows the corridor ceiling line without
  // stopping at side-room openings. Grooved couplings and two hose-valve
  // drops keep the long run serviceable and leave the leak anomaly's flange
  // as a discrete target.
  const pipeMat = mats.firePipe;
  const pipeX = fireMainX;
  const pipeY = fireMainY;
  const pipeSpans: [number, number][] = [[C.z0 + 0.4, C.z1 - 0.4]];
  pipeSpans.forEach(([s0, s1], i) => {
    const seg = CreateCylinder(
      `pipe.stand.${i}`,
      { height: s1 - s0, diameter: 0.09, tessellation: 32 },
      scene,
    );
    seg.material = pipeMat;
    seg.parent = root;
    seg.position = new Vector3(pipeX, pipeY, (s0 + s1) / 2);
    seg.rotation.x = Math.PI / 2;
    registry.register(`pipe.stand.${i}`, seg);
    // End flanges mark the accessible terminations at the airlocks.
    for (const [end, z] of [
      ["north", s0 + 0.03],
      ["south", s1 - 0.03],
    ] as const) {
      const fl = CreateCylinder(
        `pipe.flange.${end}.${i}`,
        { height: 0.055, diameter: 0.13, tessellation: 32 },
        scene,
      );
      fl.material = pipeMat;
      fl.parent = root;
      fl.position = new Vector3(pipeX, pipeY, z);
      fl.rotation.x = Math.PI / 2;
      registry.register(`pipe.flange.${end}.${i}`, fl);
    }
  });
  // Grooved steel couplings divide the straight main into serviceable stock
  // lengths; the dedicated flange at z=27.2 remains anomaly targetable.
  for (let z = 5.5; z < C.z1 - 1; z += 5.5) {
    const coupling = CreateCylinder(
      `dress.pipejoint.${z.toFixed(1)}`,
      { height: 0.055, diameter: 0.112, tessellation: 24 },
      scene,
    );
    coupling.material = mats.steel;
    coupling.parent = root;
    coupling.rotation.x = Math.PI / 2;
    coupling.position = new Vector3(pipeX, pipeY, z);
  }
  // Flanged inspection joint used by the leak anomaly, plus a second joint
  // along the south run.
  for (const fz of [27.2, 40.8]) {
    const fl = CreateCylinder(
      `pipe.flange.m${Math.round(fz)}`,
      { height: 0.055, diameter: 0.13, tessellation: 32 },
      scene,
    );
    fl.material = pipeMat;
    fl.parent = root;
    fl.position = new Vector3(pipeX, pipeY, fz);
    fl.rotation.x = Math.PI / 2;
    registry.register(`pipe.flange.m${Math.round(fz)}`, fl);
  }
  // Repeated trapeze hangers carry the standpipe from the ceiling structure:
  // anchors, threaded rods and a channel under the pipe replace the old solid
  // tabs that looked like unsupported metal plates. Rod length is derived
  // from the pipe centerline and slab underside so both ends stay connected
  // if the service band moves. A formed U-strap wraps the crown and sides.
  pipeSpans.forEach(([s0, s1]) => {
    for (let z = s0 + 2.5; z < s1 - 0.4; z += 5.5) {
      const frame = kit.boxBatch(
        `dress.pipehang.frame.${z.toFixed(1)}`,
        [
          { x: 0, y: -0.0575, z: 0, w: 0.32, h: 0.025, d: 0.045 },
          { x: 0, y: 0.05, z: 0, w: 0.105, h: 0.008, d: 0.07 },
          { x: -0.049, y: 0.0025, z: 0, w: 0.008, h: 0.095, d: 0.07 },
          { x: 0.049, y: 0.0025, z: 0, w: 0.008, h: 0.095, d: 0.07 },
          { x: -0.13, y: C.height + plenumDepth - pipeY, z: 0, w: 0.08, h: 0.025, d: 0.08 },
          { x: 0.13, y: C.height + plenumDepth - pipeY, z: 0, w: 0.08, h: 0.025, d: 0.08 },
        ],
        mats.steel,
        scene,
        root,
      );
      frame.position = new Vector3(pipeX, pipeY, z);
      const hangerBottomY = pipeY - 0.045;
      const hangerTopY = C.height + plenumDepth - 0.0125;
      const hangerLength = hangerTopY - hangerBottomY;
      for (const dx of [-0.13, 0.13]) {
        const rod = CreateCylinder(
          `dress.pipehang.rod.${z.toFixed(1)}.${dx}`,
          { height: hangerLength, diameter: 0.012, tessellation: 8 },
          scene,
        );
        rod.material = mats.steel;
        rod.parent = root;
        rod.position = new Vector3(pipeX + dx, (hangerTopY + hangerBottomY) / 2, z);
      }
    }
  });
  // two hose-valve drops — a short down-leg to a wheel at reach height
  for (const [vi, vz] of [22.6, 44.2].entries()) {
    const tee = CreateCylinder(
      `dress.pipebranch.tee.${vi}`,
      { height: 0.18, diameter: 0.14, tessellation: 24 },
      scene,
    );
    tee.material = pipeMat;
    tee.parent = root;
    tee.rotation.x = Math.PI / 2;
    tee.position = new Vector3(pipeX, pipeY, vz);
    const socket = CreateCylinder(
      `dress.pipebranch.socket.${vi}`,
      { height: 0.12, diameter: 0.08, tessellation: 20 },
      scene,
    );
    socket.material = pipeMat;
    socket.parent = root;
    socket.position = new Vector3(pipeX + 0.02, pipeY - 0.045, vz);
    const drop = CreateCylinder(
      `pipe.vdrop.${vi}`,
      { height: 1.3, diameter: 0.055, tessellation: 24 },
      scene,
    );
    drop.material = pipeMat;
    drop.parent = root;
    drop.position = new Vector3(pipeX + 0.02, pipeY - 0.65, vz);
    const valve = new TransformNode(`pipe.valve.${vi}`, scene);
    valve.parent = root;
    valve.position = new Vector3(pipeX + 0.02, pipeY - 1.32, vz);
    registry.register(`pipe.valve.${vi}`, valve);
    const wheel = CreateTorus(
      `pipe.valve.${vi}.wheel`,
      { diameter: 0.17, thickness: 0.022, tessellation: 24 },
      scene,
    );
    wheel.material = pipeMat;
    wheel.parent = valve;
    wheel.rotation.z = Math.PI / 2; // ring lies in the YZ plane, facing the corridor (−X)
    for (let s = 0; s < 3; s++) {
      const spoke = kit.box(`pipe.valve.${vi}.spoke.${s}`, 0.012, 0.012, 0.16, mats.steel, scene, valve);
      spoke.rotation.x = (s * Math.PI) / 3;
    }
    const hub = CreateCylinder(
      `pipe.valve.${vi}.hub`,
      { height: 0.05, diameter: 0.04, tessellation: 8 },
      scene,
    );
    hub.material = mats.steel;
    hub.parent = valve;
    hub.rotation.z = Math.PI / 2;
  }

  // Linear trench drain — a recessed dark trough under modular, removable
  // stainless grates. Each 1 m cover section has its own side rails and a
  // doubled end bar; the 32 mm slot pitch is actual open space, not a decal.
  const drainLength = drainEnd - drainStart;
  const drainMid = (drainStart + drainEnd) / 2;
  const drainSlope = 0.005;
  const drainInvertStart = -0.03;
  const drainFall = drainLength * drainSlope;
  const drainCh = kit.box("gully.channel", 0.2, 0.012, drainLength, mats.rubber, scene, root);
  drainCh.position = new Vector3(drainX, drainInvertStart - drainFall / 2 - 0.006, drainMid);
  drainCh.rotation.x = Math.atan(drainSlope);
  registry.register("gully.channel", drainCh);

  const channelParts: kit.BoxPart[] = [];
  const grateParts: kit.BoxPart[] = [];
  const sectionLength = 1;
  const sectionGap = 0.003;
  for (let sectionStart = drainStart; sectionStart < drainEnd; sectionStart += sectionLength) {
    const sectionEnd = Math.min(drainEnd, sectionStart + sectionLength);
    const sectionMid = (sectionStart + sectionEnd) / 2;
    const visibleLength = sectionEnd - sectionStart - sectionGap;
    const invertAtMid = drainInvertStart - (sectionMid - drainStart) * drainSlope;
    const wallBottom = invertAtMid - 0.012;
    const wallTop = -0.006;
    for (const edgeX of [-0.1, 0.1]) {
      channelParts.push({
        x: edgeX,
        y: (wallTop + wallBottom) / 2,
        z: sectionMid - drainMid,
        w: 0.012,
        h: wallTop - wallBottom,
        d: visibleLength,
      });
      grateParts.push({
        x: edgeX * 1.12,
        y: -0.003,
        z: sectionMid - drainMid,
        w: 0.014,
        h: 0.012,
        d: visibleLength,
      });
    }
    for (let slotZ = sectionStart + 0.02; slotZ < sectionEnd - 0.02; slotZ += 0.032) {
      grateParts.push({ x: 0, y: -0.003, z: slotZ - drainMid, w: 0.19, h: 0.008, d: 0.008 });
    }
    if (sectionStart > drainStart) {
      grateParts.push({ x: 0, y: -0.002, z: sectionStart - drainMid, w: 0.19, h: 0.01, d: 0.016 });
    }
  }
  kit.boxBatch("gully.channel.wall", channelParts, mats.steel, scene, root).position = new Vector3(
    drainX,
    0,
    drainMid,
  );
  kit.boxBatchesAlongZ(
    "gully.grate",
    grateParts.map((part) => ({
      ...part,
      x: part.x + drainX,
      z: part.z + drainMid,
      omitFaces: part.x === 0 ? ["+x", "-x", "-y"] : ["-y"],
    })),
    mats.steel,
    scene,
    root,
  );

  // The graded channel discharges into a short catch basin below the
  // terminal grate. A removable cover sits flush with the trench grating;
  // the outlet drops through a square service opening in the basin base.
  const sumpMid = (drainEnd + drainOpeningEnd) / 2;
  const sumpBottom = -0.55;
  const sumpTop = -0.006;
  const sumpHeight = sumpTop - sumpBottom;
  const sumpWallParts: kit.BoxPart[] = [];
  for (const edgeX of [-0.1, 0.1]) {
    sumpWallParts.push({
      x: edgeX,
      y: (sumpTop + sumpBottom) / 2,
      z: sumpMid - drainMid,
      w: 0.012,
      h: sumpHeight,
      d: sumpLength,
    });
  }
  sumpWallParts.push({
    x: 0,
    y: (sumpTop + sumpBottom) / 2,
    z: drainOpeningEnd - drainMid - 0.006,
    w: 0.2,
    h: sumpHeight,
    d: 0.012,
  });
  kit.boxBatch("gully.sump.walls", sumpWallParts, mats.steel, scene, root).position = new Vector3(
    drainX,
    0,
    drainMid,
  );

  const sumpBaseParts: kit.BoxPart[] = [
    { x: -0.085, y: sumpBottom - 0.01, z: sumpMid - drainMid, w: 0.07, h: 0.02, d: sumpLength },
    { x: 0.085, y: sumpBottom - 0.01, z: sumpMid - drainMid, w: 0.07, h: 0.02, d: sumpLength },
    { x: 0, y: sumpBottom - 0.01, z: sumpMid - drainMid - 0.1, w: 0.1, h: 0.02, d: 0.1 },
    { x: 0, y: sumpBottom - 0.01, z: sumpMid - drainMid + 0.1, w: 0.1, h: 0.02, d: 0.1 },
  ];
  kit.boxBatch("gully.sump.base", sumpBaseParts, mats.rubber, scene, root).position = new Vector3(
    drainX,
    0,
    drainMid,
  );
  const outlet = CreateCylinder("gully.outlet", { height: 0.5, diameter: 0.09, tessellation: 16 }, scene);
  outlet.material = mats.rubber;
  outlet.parent = root;
  outlet.position = new Vector3(drainX, sumpBottom - 0.25, sumpMid);

  const sumpGrateParts: kit.BoxPart[] = [];
  for (const edgeX of [-0.1, 0.1]) {
    sumpGrateParts.push({
      x: edgeX * 1.12,
      y: -0.003,
      z: sumpMid - drainMid,
      w: 0.014,
      h: 0.012,
      d: sumpLength,
    });
  }
  sumpGrateParts.push(
    { x: 0, y: -0.002, z: drainEnd - drainMid + 0.012, w: 0.22, h: 0.01, d: 0.016 },
    { x: 0, y: -0.002, z: drainOpeningEnd - drainMid - 0.012, w: 0.22, h: 0.01, d: 0.016 },
  );
  for (let slotZ = drainEnd + 0.02; slotZ < drainOpeningEnd - 0.02; slotZ += 0.032) {
    sumpGrateParts.push({ x: 0, y: -0.003, z: slotZ - drainMid, w: 0.19, h: 0.008, d: 0.008 });
  }
  kit.boxBatch("gully.sump.grate", sumpGrateParts, mats.steel, scene, root).position = new Vector3(
    drainX,
    0,
    drainMid,
  );

  // pilot lamps beside each airlock mouth — the amber "route open"
  // indicator you learn to glance at before committing
  for (const [tag, fz, dir] of [
    ["n", 0.03, 1],
    ["s", 54.97, -1],
  ] as const) {
    const housing = kit.box(`dress.doorlight.${tag}`, 0.08, 0.2, 0.1, mats.steel, scene, root);
    housing.position = new Vector3(C.xHalf - 0.3, 1.95, fz);
    // south lamp registered (not merged): pilot.dead kills it
    const lampName = tag === "s" ? "pilot.south" : `dress.doorlight.${tag}.lamp`;
    const lamp = kit.box(lampName, 0.04, 0.12, 0.05, mats.commitmentStripe, scene, root);
    lamp.position = new Vector3(C.xHalf - 0.3, 1.95, fz + dir * 0.07);
    if (tag === "s") registry.register("pilot.south", lamp);
  }

  // One 600 mm mineral tile is absent from the T-grid. The structural slab
  // above remains visible through the shallow plenum; fasten the electrical
  // box to it and keep the EMT and short flex drop inside the opening.
  const jbox = kit.box("dress.ceilvoid.jbox", 0.16, 0.08, 0.14, mats.servicePanel, scene, root);
  jbox.position = new Vector3(-1.38, C.height + 0.18, 22.48);
  const jboxMounts: kit.BoxPart[] = [];
  for (const mountX of [-1.44, -1.32]) {
    jboxMounts.push(
      { x: mountX, y: C.height + 0.26, z: 22.48, w: 0.012, h: 0.08, d: 0.012 },
      { x: mountX, y: C.height + plenumDepth + 0.005, z: 22.48, w: 0.036, h: 0.01, d: 0.03 },
    );
  }
  kit.boxBatch("dress.ceilvoid.mounts", jboxMounts, mats.steel, scene, root);
  const conduit = CreateCylinder(
    "dress.ceilvoid.conduit",
    { height: 0.34, diameter: 0.018, tessellation: 12 },
    scene,
  );
  conduit.material = mats.steel;
  conduit.parent = root;
  conduit.rotation.z = Math.PI / 2;
  conduit.position = new Vector3(-1.13, C.height + 0.18, 22.48);
  kit.boxBatch(
    "dress.ceilvoid.conduitSaddle",
    [{ x: -1.13, y: C.height + 0.205, z: 22.48, w: 0.04, h: 0.012, d: 0.035 }],
    mats.steel,
    scene,
    root,
  );
  const cableGland = CreateCylinder(
    "dress.ceilvoid.gland",
    { height: 0.045, diameter: 0.03, tessellation: 12 },
    scene,
  );
  cableGland.material = mats.steel;
  cableGland.parent = root;
  cableGland.position = new Vector3(-0.96, C.height + 0.18, 22.48);
  const cable = CreateCylinder(
    "dress.ceilvoid.cable",
    { height: 0.14, diameter: 0.012, tessellation: 10 },
    scene,
  );
  cable.material = cableJacket;
  cable.parent = root;
  cable.position = new Vector3(-0.96, C.height + 0.095, 22.48);
  // damp staining bleeding down the wall under each vent grille
  for (const [sx, vz] of ventSpots) {
    const st = kit.plane(`dress.grime.${sx}.${vz}`, 0.7, 1.15, mats.wallWear, scene, root);
    st.position = new Vector3(sx * (C.xHalf - 0.065), 2.05, vz);
    st.rotation.y = sx < 0 ? -Math.PI / 2 : Math.PI / 2;
  }

  // ─── the patina — permanent wear the CH I corridor should already
  // carry: hairline tile cracks, rust weeps under steelwork, gum spots,
  // a mismatched repair tile, one faint ceiling halo. Baseline decals
  // fold as dress.pat.*; the four registered patina.* nodes are anomaly
  // anchors for the "new damage" set below.
  {
    const crackMat = new StandardMaterial("mat.pat.crack", scene);
    crackMat.diffuseColor = new Color3(0.05, 0.045, 0.04);
    crackMat.specularColor = Color3.Black();
    const rustMat = new StandardMaterial("mat.pat.rust", scene);
    rustMat.diffuseColor = new Color3(0.32, 0.16, 0.06);
    rustMat.specularColor = new Color3(0.04, 0.03, 0.02);
    const gumMat = new StandardMaterial("mat.pat.gum", scene);
    gumMat.diffuseColor = new Color3(0.11, 0.1, 0.09);
    gumMat.specularColor = Color3.Black();
    const haloMat = new StandardMaterial("mat.pat.halo", scene);
    haloMat.diffuseColor = new Color3(0.3, 0.26, 0.18);
    haloMat.alpha = 0.34;
    haloMat.specularColor = Color3.Black();

    // hairline cracks wandering down the tiles — thin angled seams
    for (const [sx, cz, cy, ang, len] of [
      [-1, 10.5, 1.9, 0.35, 0.7],
      [-1, 31.8, 1.2, -0.5, 0.55],
      [1, 8.2, 2.1, -0.3, 0.6],
      [1, 36.4, 1.6, 0.45, 0.75],
      [1, 48.9, 0.9, -0.6, 0.5],
    ] as const) {
      const c = kit.box(`dress.pat.crack.${sx}.${cz}`, 0.014, len, 0.01, crackMat, scene, root);
      c.position = new Vector3(sx * (C.xHalf - 0.048), cy, cz);
      c.rotation.x = ang;
    }
    // rust weeps — under the jboxes and the pipe straps, short brown runs
    for (const [sx, wz, wy] of [
      [-1, 7, 1.62],
      [-1, 26, 1.62],
      [1, 19, 1.62],
      [1, 41, 1.62],
    ] as const) {
      const w = kit.box(`dress.pat.rust.${sx}.${wz}`, 0.012, 0.34, 0.09, rustMat, scene, root);
      w.position = new Vector3(sx * (C.xHalf - 0.05), wy - 0.2, wz);
    }
    // gum spots — dark coins on the walkway near the furniture
    for (const [gx, gz] of [
      [-1.0, 16.8],
      [0.6, 29.4],
      [-0.5, 44.6],
      [0.9, 51.8],
      [-1.2, 33.2],
    ] as const) {
      const gumSpot = kit.box(`dress.pat.gum.${gx}.${gz}`, 0.045, 0.005, 0.04, gumMat, scene, root);
      gumSpot.position = new Vector3(gx, 0.013, gz);
      gumSpot.rotation.y = gx * 2.7;
    }
    // heel scuffs at the airlock thresholds
    for (const [sx2, sz] of [
      [-0.4, 1.4],
      [0.5, 53.6],
    ] as const) {
      const sc = kit.box(`dress.pat.scuff.${sx2}.${sz}`, 0.16, 0.004, 0.03, gumMat, scene, root);
      sc.position = new Vector3(sx2, 0.012, sz);
      sc.rotation.y = 0.4 + sx2;
    }

    // REGISTERED anchors for the new-damage anomalies:
    // a mismatched repair tile (paler than the field) on the west wall
    const patchMat = new StandardMaterial("mat.pat.patch", scene);
    patchMat.diffuseColor = new Color3(0.5, 0.48, 0.44); // paler than the tile field
    patchMat.specularColor = new Color3(0.04, 0.04, 0.04);
    const patch = kit.plane("patina.patch", 0.5, 0.42, patchMat, scene, root);
    patch.position = new Vector3(-(C.xHalf - 0.052), 1.35, 28.4);
    patch.rotation.y = -Math.PI / 2;
    registry.register("patina.patch", patch);
    // empty anchor where a crack can GROW (east wall, eye height, z 33)
    const crackAnchor = new TransformNode("patina.crack", scene);
    crackAnchor.parent = root;
    crackAnchor.position = new Vector3(C.xHalf - 0.05, 1.5, 33.2);
    registry.register("patina.crack", crackAnchor);
    // a faint ceiling halo that can SPREAD (over z 41, near a grille)
    const halo = kit.plane("patina.halo", 0.9, 0.7, haloMat, scene, root);
    halo.position = new Vector3(0.6, C.height - 0.004, 41.2);
    halo.rotation.x = Math.PI / 2;
    registry.register("patina.halo", halo);
  }

  // ─── maintenance workbench — the west wall hugging the bay mouth
  // (z≈44.5–46.1) reads as the bay's working bench: fold-down bench,
  // pegboard with painted tool shadows (one hook empty), cable spool,
  // task lamp
  {
    const benchZ = 45.3;
    groundContact("dress.bench.contact", -C.xHalf + 0.32, benchZ, 0.74, 1.82);
    const wtop = kit.box("dress.bench.top", 0.56, 0.06, 1.6, mats.steel, scene, root);
    wtop.position = new Vector3(-C.xHalf + 0.32, 0.86, benchZ);
    for (const dz of [-0.68, 0.68]) {
      const leg = kit.box(`dress.bench.leg.${dz}`, 0.05, 0.84, 0.05, mats.steel, scene, root);
      leg.position = new Vector3(-C.xHalf + 0.52, 0.42, benchZ + dz);
      const wallLeg = kit.box(`dress.bench.wleg.${dz}`, 0.04, 0.84, 0.04, mats.steel, scene, root);
      wallLeg.position = new Vector3(-C.xHalf + 0.08, 0.42, benchZ + dz);
    }
    colliders.push(
      kit.collider(
        "dress.bench.col",
        0.62,
        0.9,
        1.7,
        new Vector3(-C.xHalf + 0.32, 0.45, benchZ),
        scene,
        root,
      ),
    );
    // pegboard — dark hardboard, peg holes, four tool shadows; the
    // centre hook's tool is gone, its outline left behind
    const pegTex = new DynamicTexture("tex.pegboard", { width: 384, height: 256 }, scene, true);
    const pc = pegTex.getContext() as unknown as CanvasRenderingContext2D;
    pc.scale(3, 3);
    pc.fillStyle = "#2b2e31";
    pc.fillRect(0, 0, 128, 85);
    pc.fillStyle = "#1b1d1f";
    for (let y = 6; y < 82; y += 8) for (let x = 6; x < 126; x += 8) pc.fillRect(x, y, 1.4, 1.4);
    pc.strokeStyle = "#16191b";
    pc.lineWidth = 2.4;
    // The dark outlines remain as small cast shadows below the real metal
    // tools. Their empty dashed pocket is the one missing hook.
    pc.strokeRect(10, 14, 6, 34);
    pc.beginPath();
    pc.arc(13, 10, 6, Math.PI * 0.7, Math.PI * 1.7);
    pc.stroke();
    // hammer
    pc.strokeRect(34, 16, 5, 30);
    pc.strokeRect(30, 10, 14, 8);
    // snips
    pc.beginPath();
    pc.moveTo(62, 44);
    pc.lineTo(68, 12);
    pc.lineTo(73, 44);
    pc.moveTo(62, 44);
    pc.quadraticCurveTo(67, 52, 73, 44);
    pc.stroke();
    // empty hook — the missing fourth tool's dashed outline
    pc.setLineDash([3, 3]);
    pc.strokeStyle = "#565c61";
    pc.strokeRect(96, 16, 7, 30);
    pc.setLineDash([]);
    pc.fillStyle = "#565c61";
    pc.fillRect(97, 12, 5, 3);
    pc.font = "5px monospace";
    pc.fillText("SPARE", 95, 56);
    pegTex.update();
    const pegMat = new StandardMaterial("mat.pegboard", scene);
    pegMat.diffuseTexture = pegTex;
    pegMat.emissiveTexture = pegTex;
    pegMat.emissiveColor = new Color3(0.55, 0.55, 0.5);
    pegMat.specularColor = new Color3(0.02, 0.02, 0.02);
    const peg = kit.plane("dress.bench.pegboard", 1.5, 0.95, pegMat, scene, root);
    peg.position = new Vector3(-C.xHalf + 0.065, 1.62, benchZ);
    peg.rotation.y = -Math.PI / 2;
    // Tools project from the pegboard instead of being printed on its face.
    // A small powder-coated grip and bright steel edges catch the task lamp
    // separately, which gives the maintenance station real depth at walking
    // distance while keeping the empty-hook anomaly as a flat shadow cue.
    const toolX = -C.xHalf + 0.105;
    const toolSteel = mats.steel;
    const toolDark = new StandardMaterial("mat.bench.toolGrip", scene);
    toolDark.diffuseColor = new Color3(0.095, 0.088, 0.075);
    toolDark.specularColor = new Color3(0.04, 0.035, 0.03);
    const wrenchZ = benchZ - 0.56;
    const wrenchShank = kit.box("dress.bench.wrench.shank", 0.022, 0.29, 0.036, toolSteel, scene, root);
    wrenchShank.position = new Vector3(toolX, 1.66, wrenchZ);
    for (const side of [-1, 1]) {
      const jaw = kit.box(`dress.bench.wrench.jaw.${side}`, 0.022, 0.075, 0.016, toolSteel, scene, root);
      jaw.position = new Vector3(toolX, 1.82, wrenchZ + side * 0.024);
    }
    const wrenchEye = CreateTorus(
      "dress.bench.wrench.eye",
      { diameter: 0.052, thickness: 0.009, tessellation: 20 },
      scene,
    );
    wrenchEye.material = toolSteel;
    wrenchEye.parent = root;
    wrenchEye.rotation.z = Math.PI / 2;
    wrenchEye.position = new Vector3(toolX + 0.014, 1.47, wrenchZ);

    const hammerZ = benchZ - 0.31;
    const hammerHandle = kit.box("dress.bench.hammer.handle", 0.025, 0.28, 0.034, toolDark, scene, root);
    hammerHandle.position = new Vector3(toolX, 1.62, hammerZ);
    const hammerNeck = kit.box("dress.bench.hammer.neck", 0.035, 0.09, 0.026, toolSteel, scene, root);
    hammerNeck.position = new Vector3(toolX, 1.81, hammerZ);
    const hammerHead = kit.box("dress.bench.hammer.head", 0.04, 0.055, 0.15, toolSteel, scene, root);
    hammerHead.position = new Vector3(toolX, 1.87, hammerZ);
    const hammerFace = kit.box("dress.bench.hammer.face", 0.044, 0.063, 0.018, toolSteel, scene, root);
    hammerFace.position = new Vector3(toolX, 1.87, hammerZ - 0.082);

    const snipsZ = benchZ + 0.28;
    for (const side of [-1, 1] as const) {
      const handle = kit.box(`dress.bench.snips.handle.${side}`, 0.024, 0.19, 0.026, toolDark, scene, root);
      handle.position = new Vector3(toolX, 1.56, snipsZ + side * 0.04);
      handle.rotation.x = side * 0.22;
      const blade = kit.box(`dress.bench.snips.blade.${side}`, 0.018, 0.15, 0.018, toolSteel, scene, root);
      blade.position = new Vector3(toolX + 0.004, 1.76, snipsZ - side * 0.027);
      blade.rotation.x = -side * 0.16;
    }
    const snipsPivot = CreateCylinder(
      "dress.bench.snips.pivot",
      { height: 0.026, diameter: 0.04, tessellation: 16 },
      scene,
    );
    snipsPivot.material = toolSteel;
    snipsPivot.parent = root;
    snipsPivot.rotation.z = Math.PI / 2;
    snipsPivot.position = new Vector3(toolX + 0.014, 1.68, snipsZ);
    // shelf + clipped task lamp, faint warm glow under it
    const wshelf = kit.box("dress.bench.shelf", 0.32, 0.04, 1.2, mats.steel, scene, root);
    wshelf.position = new Vector3(-C.xHalf + 0.18, 2.24, benchZ);
    const lampShell = kit.box("dress.bench.lampshell", 0.12, 0.08, 0.1, mats.steel, scene, root);
    lampShell.position = new Vector3(-C.xHalf + 0.18, 2.16, benchZ - 0.32);
    const benchLampMat = new StandardMaterial("mat.benchlamp", scene);
    benchLampMat.diffuseColor = new Color3(0.3, 0.24, 0.14);
    benchLampMat.emissiveColor = new Color3(0.5, 0.38, 0.2);
    const lampGlow = kit.box("dress.bench.lampglow", 0.08, 0.025, 0.06, benchLampMat, scene, root);
    lampGlow.position = new Vector3(-C.xHalf + 0.18, 2.11, benchZ - 0.32);
    // cable spool under the bench — wound drum on an axle
    const spool = CreateCylinder(
      "dress.bench.spool",
      { diameter: 0.5, height: 0.34, tessellation: 18 },
      scene,
    );
    spool.rotation.z = Math.PI / 2;
    spool.position = new Vector3(-C.xHalf + 0.34, 0.26, benchZ + 0.42);
    const spoolCenterX = -C.xHalf + 0.34;
    const spoolCenterY = 0.26;
    const spoolCenterZ = benchZ + 0.42;
    const spoolDrumMat = new StandardMaterial("mat.bench.spool.drum", scene);
    spoolDrumMat.diffuseColor = new Color3(0.12, 0.115, 0.105);
    spoolDrumMat.specularColor = new Color3(0.055, 0.052, 0.048);
    spool.material = spoolDrumMat;
    const spoolFlangeMat = new StandardMaterial("mat.bench.spool.flange", scene);
    spoolFlangeMat.diffuseColor = new Color3(0.12, 0.13, 0.13);
    spoolFlangeMat.specularColor = new Color3(0.035, 0.038, 0.038);
    spoolFlangeMat.specularPower = 18;
    const spoolCableMat = new StandardMaterial("mat.bench.spool.cable", scene);
    spoolCableMat.diffuseColor = new Color3(0.075, 0.07, 0.062);
    spoolCableMat.specularColor = new Color3(0.025, 0.024, 0.022);
    const spoolHubMat = new StandardMaterial("mat.bench.spool.hub", scene);
    spoolHubMat.diffuseColor = new Color3(0.2, 0.205, 0.205);
    spoolHubMat.specularColor = new Color3(0.06, 0.065, 0.065);
    spoolHubMat.specularPower = 28;
    for (const side of [-1, 1] as const) {
      const flange = CreateCylinder(
        `dress.bench.spool.flange.${side < 0 ? "near" : "far"}`,
        { diameter: 0.54, height: 0.024, tessellation: 32 },
        scene,
      );
      flange.material = spoolFlangeMat;
      flange.rotation.z = Math.PI / 2;
      flange.position = new Vector3(spoolCenterX + side * 0.158, spoolCenterY, spoolCenterZ);
      const hub = CreateCylinder(
        `dress.bench.spool.hub.${side < 0 ? "near" : "far"}`,
        { diameter: 0.11, height: 0.034, tessellation: 24 },
        scene,
      );
      hub.material = spoolHubMat;
      hub.rotation.z = Math.PI / 2;
      hub.position = new Vector3(spoolCenterX + side * 0.178, spoolCenterY, spoolCenterZ);
      const groove = CreateTorus(
        `dress.bench.spool.groove.${side < 0 ? "near" : "far"}`,
        { diameter: 0.43, thickness: 0.008, tessellation: 32 },
        scene,
      );
      groove.material = spoolFlangeMat;
      groove.rotation.z = Math.PI / 2;
      groove.position = new Vector3(spoolCenterX + side * 0.173, spoolCenterY, spoolCenterZ);
    }
    for (let turn = 0; turn < 5; turn++) {
      const wrap = CreateTorus(
        `dress.bench.spool.wrap.${turn}`,
        { diameter: 0.5, thickness: 0.012, tessellation: 24 },
        scene,
      );
      wrap.material = spoolCableMat;
      wrap.rotation.z = Math.PI / 2;
      wrap.position = new Vector3(spoolCenterX - 0.11 + turn * 0.055, spoolCenterY, spoolCenterZ);
    }
    const spoolAxle = kit.box("dress.bench.saxle", 0.38, 0.04, 0.04, mats.steel, scene, root);
    spoolAxle.position = new Vector3(spoolCenterX, spoolCenterY, spoolCenterZ);
    // hand tools left on the bench
    const wRng = new RngStream("loop.dressing", runSeed, "workbench");
    for (let i = 0; i < 4; i++) {
      const tool = kit.box(
        `dress.bench.tool.${i}`,
        wRng.range(0.06, 0.16),
        0.025,
        wRng.range(0.03, 0.07),
        i === 3 ? mats.rubber : mats.steel,
        scene,
        root,
      );
      tool.position = new Vector3(-C.xHalf + wRng.range(0.14, 0.5), 0.9, benchZ + wRng.range(-0.62, 0.62));
      tool.rotation.y = wRng.range(0, Math.PI);
    }
  }

  // signs
  const sGallery = kit.wallSign("sign.gallery", mats, scene, root, registry, 1.5, 0.45);
  sGallery.position = new Vector3(C.xHalf - 0.08, 2.22, 26);
  // plane front face is −z: right wall (+x) needs +π/2 to face the room
  sGallery.rotation.y = Math.PI / 2;
  const sClinic = kit.wallSign("sign.clinic", mats, scene, root, registry, 1.5, 0.45);
  sClinic.position = new Vector3(-C.xHalf + 0.08, 2.5, 37);
  sClinic.rotation.y = -Math.PI / 2;
  // safety placard further along the clinic stretch — fills the bare
  // panel field between the clinic sign and the junction pilasters
  const sSafety = kit.wallSign("sign.safety", mats, scene, root, registry, 0.85, 0.28);
  sSafety.position = new Vector3(-C.xHalf + 0.06, 1.82, 41.5);
  sSafety.rotation.y = -Math.PI / 2;
  const sJunction = kit.hangingSign("sign.junction", mats, scene, root, registry, C.height);
  sJunction.position.x = 0;
  sJunction.position.z = 45;
  // route branding at the entry — the stretch before the notice board
  const sIntake = kit.wallSign("sign.intake", mats, scene, root, registry, 1.3, 0.4);
  sIntake.position = new Vector3(C.xHalf - 0.08, 2.3, 3.0);
  sIntake.rotation.y = Math.PI / 2;
  // ceiling cove — a soft dark line where wall meets ceiling on both
  // runs, so the junction reads as a finished edge not a hard seam
  for (const sx of [-1, 1]) {
    const spans: [number, number][] =
      sx < 0
        ? [
            [C.z0, BAY_Z0],
            [BAY_Z1, C.z1],
          ]
        : [
            [C.z0, 15.0],
            [16.0, WASH_Z0],
            [WASH_Z1, LOB_Z0],
            [LOB_Z1, C.z1],
          ];
    spans.forEach(([s0, s1], i) => {
      const cove = kit.plane(`dress.cove.${sx}${i ? ".s" : ""}`, s1 - s0, 0.14, mats.aoStrip, scene, root);
      cove.position = new Vector3(sx * (C.xHalf - 0.03), 2.93, (s0 + s1) / 2);
      cove.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      cove.rotation.z = Math.PI; // solid edge up at the ceiling line
    });
  }

  // clinic shuttered counter LEFT z 35–40
  const counterFinish = mats.servicePanel.clone("mat.clinic.counter.finish");
  counterFinish.albedoColor = new Color3(0.56, 0.58, 0.57);
  counterFinish.roughness = 0.72;
  counterFinish.environmentIntensity = 0.72;
  const counterStone = mats.concrete.clone("mat.clinic.counter.stone");
  const counterStoneAlbedo = tex.concrete.clone();
  counterStoneAlbedo.name = "tex.clinic.counter.stone";
  counterStoneAlbedo.uScale = 5;
  counterStoneAlbedo.vScale = 2;
  counterStone.albedoTexture = counterStoneAlbedo;
  counterStone.albedoColor = new Color3(0.88, 0.89, 0.87);
  counterStone.roughness = 0.56;
  counterStone.environmentIntensity = 0.48;
  counterStone.clearCoat.isEnabled = true;
  counterStone.clearCoat.intensity = 0.1;
  counterStone.clearCoat.roughness = 0.46;
  const counterStoneRelief = tex.concreteBump.clone() as Texture;
  counterStoneRelief.uScale = 5;
  counterStoneRelief.vScale = 2;
  counterStoneRelief.level = 0.16;
  counterStone.bumpTexture = counterStoneRelief;
  const counter = kit.roundedBox("clinic.counter", 0.6, 1.05, 4.2, counterFinish, scene, root);
  counter.position = new Vector3(-C.xHalf + 0.35, 0.525, 37);
  registry.register("clinic.counter", counter);
  colliders.push(kit.collider("clinic.counter.col", 0.7, 1.1, 4.4, counter.position.clone(), scene, root));
  const shutter = kit.box("clinic.shutter", 0.08, 1.3, 4.2, mats.shutter, scene, root);
  shutter.position = new Vector3(-C.xHalf + 0.06, 1.75, 37);
  registry.register("clinic.shutter", shutter);
  colliders.push(kit.collider("clinic.shutter.col", 0.1, 1.4, 4.4, shutter.position.clone(), scene, root));
  // counter dressing — children of the counter so clinic anomalies ride
  const ctop = kit.box("clinic.counter.top", 0.66, 0.035, 4.3, counterStone, scene);
  ctop.parent = counter;
  ctop.position = new Vector3(0, 0.54, 0);
  const ckick = kit.box("clinic.counter.kick", 0.02, 0.12, 4.1, mats.rubber, scene);
  ckick.parent = counter;
  ckick.position = new Vector3(0.295, -0.45, 0);
  // Four replaceable powder-coated service panels sit within the counter
  // carcass. Dark 6 mm reveals make the seams physical and retain a small
  // shadow gap at each end instead of presenting a single blank monolith.
  const counterPanelSeam = new StandardMaterial("mat.clinic.counter.seam", scene);
  counterPanelSeam.diffuseColor = new Color3(0.22, 0.23, 0.22);
  counterPanelSeam.specularColor = new Color3(0.025, 0.025, 0.024);
  for (let bay = 0; bay < 4; bay++) {
    const z = -1.575 + bay * 1.05;
    const panel = kit.box(`clinic.counter.panel.${bay}`, 0.02, 0.78, 1.02, counterFinish, scene);
    panel.parent = counter;
    panel.position = new Vector3(0.321, -0.015, z);
  }
  for (let seamIndex = 0; seamIndex < 3; seamIndex++) {
    const seam = kit.box(`clinic.counter.panel.seam.${seamIndex}`, 0.022, 0.8, 0.02, counterPanelSeam, scene);
    seam.parent = counter;
    seam.position = new Vector3(0.309, -0.015, -1.05 + seamIndex * 1.05);
  }
  const tray = kit.box("clinic.counter.tray", 0.24, 0.05, 0.34, mats.rubber, scene);
  tray.parent = counter;
  tray.position = new Vector3(0.12, 0.56, -1.3);
  for (let si = 0; si < 2; si++) {
    const sheet = kit.plane(`clinic.counter.sheet.${si}`, 0.18, 0.24, paperMaterial(scene), scene);
    sheet.parent = counter;
    sheet.position = new Vector3(0.12 + si * 0.01, 0.585 + si * 0.004, -1.3);
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = si * 0.4 - 0.2;
  }
  const bell = CreateCylinder(
    "clinic.counter.bell",
    { height: 0.05, diameterTop: 0.045, diameterBottom: 0.07, tessellation: 12 },
    scene,
  );
  bell.material = mats.steel;
  bell.parent = counter;
  bell.position = new Vector3(0.15, 0.59, 0.9);
  registry.register("clinic.counter.bell", bell);
  // shutter hardware — bottom lock band + center lock case + wicket slot
  const lockband = kit.box("clinic.shutter.lockband", 0.02, 0.14, 4.2, mats.rubber, scene);
  lockband.parent = shutter;
  lockband.position = new Vector3(0.045, -0.58, 0);
  const lock = kit.box("clinic.shutter.lock", 0.03, 0.1, 0.14, mats.rubber, scene);
  lock.parent = shutter;
  lock.position = new Vector3(0.045, -0.5, 0);
  const wicket = kit.box("clinic.shutter.wicket", 0.02, 0.28, 0.55, mats.rubber, scene);
  wicket.parent = shutter;
  wicket.position = new Vector3(0.045, -0.45, -0.8);
  // a typed notice taped to the shutter glass above the wicket —
  // "INTAKE B — CLOSED 22:00–06:00" as a plain paper sheet
  const sNote = kit.plane("clinic.shutter.note", 0.2, 0.26, paperMaterial(scene), scene);
  sNote.parent = shutter;
  sNote.position = new Vector3(0.048, 0.18, -0.8);
  sNote.rotation.y = -Math.PI / 2;
  const sTape = kit.box("clinic.shutter.tape", 0.01, 0.03, 0.1, mats.steel, scene);
  sTape.parent = shutter;
  sTape.position = new Vector3(0.045, 0.32, -0.8);

  // master clock LEFT z=24, mounted above the records cabinets (top y=2.2)
  kit.clock(mats, scene, root, registry);
  const clockRoot = registry.get("clock.face").parent as TransformNode;
  clockRoot.position = new Vector3(-C.xHalf + 0.1, 2.52, 24);
  clockRoot.rotation.y = Math.PI / 2;

  // CCTV at four corners
  const cams: [number, number][] = [
    [-1.6, 3],
    [1.6, 20],
    [-1.6, 40],
    [1.6, 52],
  ];
  cams.forEach(([x, z], i) => {
    const cam = kit.cctv(`cctv.${i}`, mats, scene, root, registry);
    cam.position = new Vector3(x, C.height - 0.15, z);
    cam.rotation.y = z < 27 ? 0 : Math.PI;
  });

  // service junction conduits — the pipe run now lives INSIDE the bay
  // along its back wall instead of crossing the mouth in mid-air
  for (let i = 0; i < 3; i++) {
    // junction.pipeN (no dot) — junction.pipe. is a merge prefix; a
    // registered mesh folded into a batch leaves anomalies animating air
    const pipe = kit.box(`junction.pipe${i}`, 0.07, 0.07, 2.9, mats.steel, scene, root);
    pipe.position = new Vector3(-C.xHalf - BAY_DEPTH + 0.1, C.height - 0.4 - i * 0.12, BAY_ZC);
    registry.register(`junction.pipe${i}`, pipe);
  }
  // Two short takeoffs connect the machine's top stubs to the upper back-wall
  // manifold. The previous vertical risers sat inside the cabinet volume and
  // ended short of the pipes, so they read as broken service runs.
  const manifoldX = -C.xHalf - BAY_DEPTH + 0.1;
  const machineX = -C.xHalf - BAY_DEPTH + 0.38;
  const machineStubX = machineX + 0.2;
  const branchCenterX = (manifoldX + machineStubX) / 2;
  const branchLength = machineStubX - manifoldX + 0.06;
  const machineStubOffsets = [
    [-0.3, "a"],
    [0.25, "b"],
  ] as const;
  const branchZs = machineStubOffsets.map(([offset]) => BAY_ZC + offset);
  const branchParts: kit.BoxPart[] = [];
  for (const branchZ of branchZs) {
    // The terminal collars overlap both the manifold and machine stub by
    // 30 mm, giving the three pieces a legible continuous connection.
    branchParts.push(
      { x: branchCenterX, y: 2.6, z: branchZ, w: branchLength, h: 0.07, d: 0.07 },
      { x: manifoldX, y: 2.6, z: branchZ, w: 0.11, h: 0.1, d: 0.1 },
      { x: machineStubX, y: 2.6, z: branchZ, w: 0.11, h: 0.1, d: 0.1 },
    );
  }
  kit.boxBatch("junction.pipe.branches", branchParts, mats.steel, scene, root);
  const stack = kit.box("junction.pipe.stack", 0.09, 2.7, 0.09, mats.steel, scene, root);
  stack.position = new Vector3(-C.xHalf + 0.12, 1.35, 44.3);
  const stackBase = kit.box("junction.pipe.stackbase", 0.16, 0.3, 0.16, mats.rubber, scene, root);
  stackBase.position = new Vector3(-C.xHalf + 0.12, 0.15, 44.3);
  // the extraction machine sits INSIDE the bay, centred on it — its
  // dressed face still reads to the corridor, and it no longer eats
  // a chunk of the walkway
  const machineFinish = mats.servicePanel.clone("mat.junction.machine") ?? mats.servicePanel;
  machineFinish.albedoColor = new Color3(0.42, 0.435, 0.42);
  machineFinish.environmentIntensity = 0.9;
  const machine = kit.box("junction.machine", 0.6, 1.9, 1.2, machineFinish, scene, root);
  machine.position = new Vector3(machineX, 0.95, BAY_ZC);
  registry.register("junction.machine", machine);
  colliders.push(kit.collider("junction.machine.col", 0.7, 2.0, 1.3, machine.position.clone(), scene, root));
  const machineLamp = kit.box("junction.machine.lamp", 0.06, 0.06, 0.06, mats.trofferLit, scene, root);
  machineLamp.position = new Vector3(-C.xHalf - BAY_DEPTH + 0.71, 1.78, BAY_ZC - 0.3);
  registry.register("junction.machine.lamp", machineLamp);
  // machine face detail — gauge dial, vent slats, access seam (children
  // of the cabinet so they ride any anomaly that moves it)
  const gauge = CreateCylinder(
    "junction.machine.gauge",
    { height: 0.03, diameter: 0.16, tessellation: 14 },
    scene,
  );
  gauge.material = mats.steel;
  gauge.parent = machine;
  gauge.rotation.z = Math.PI / 2;
  gauge.position = new Vector3(0.41, 0.55, -0.2);
  const gaugeFace = CreateCylinder(
    "junction.machine.dial",
    { height: 0.035, diameter: 0.12, tessellation: 14 },
    scene,
  );
  gaugeFace.material = mats.trofferLit;
  gaugeFace.parent = machine;
  gaugeFace.rotation.z = Math.PI / 2;
  gaugeFace.position = new Vector3(0.41, 0.55, -0.2);
  for (let i = 0; i < 4; i++) {
    const vent = kit.box(`junction.machine.vent.${i}`, 0.02, 0.03, 0.7, mats.rubber, scene);
    vent.parent = machine;
    vent.position = new Vector3(0.41, -0.45 - i * 0.08, 0);
  }
  // control strip — three status lamps in a row + maker's plate, so the
  // corridor face reads as equipment, not a slab
  const lampRow = [mats.cabinetRed, mats.guideIndicator, mats.trofferDim];
  lampRow.forEach((lm, i) => {
    const lamp = kit.box(`junction.machine.swl.${i}`, 0.025, 0.03, 0.03, lm, scene);
    lamp.parent = machine;
    lamp.position = new Vector3(0.41, 0.78, -0.3 + i * 0.12);
  });
  const plate = kit.box("junction.machine.plate", 0.015, 0.14, 0.4, mats.steel, scene);
  plate.parent = machine;
  plate.position = new Vector3(0.41, 0.2, 0.1);
  // extraction fan — the machine's one moving part: a dark circular
  // opening, a 4-blade rotor turning behind grille bars. Anomalies
  // throttle it through world.fanSpeed (machine.silence spins it only
  // while observed, blackout kills it with the feed)
  const fanOpen = CreateCylinder(
    "junction.machine.fanopen",
    { height: 0.02, diameter: 0.3, tessellation: 20 },
    scene,
  );
  fanOpen.material = mats.rubber;
  fanOpen.parent = machine;
  fanOpen.rotation.z = Math.PI / 2;
  fanOpen.position = new Vector3(0.405, -0.12, 0);
  const fanRotor = new TransformNode("junction.machine.fan", scene);
  fanRotor.parent = machine;
  fanRotor.position = new Vector3(0.415, -0.12, 0);
  registry.register("junction.machine.fan", fanRotor);
  // two crossed blades through the hub — four tips spinning in the
  // grille's plane (rotation.x is the spin axis)
  for (const [a, stag] of [
    [0, "a"],
    [Math.PI / 2, "b"],
  ] as const) {
    const blade = kit.box(`junction.machine.fanblade.${stag}`, 0.008, 0.24, 0.045, mats.steel, scene);
    blade.parent = fanRotor;
    blade.rotation.x = a;
  }
  const fanHub = CreateCylinder(
    "junction.machine.fanhub",
    { height: 0.03, diameter: 0.07, tessellation: 12 },
    scene,
  );
  fanHub.material = mats.rubber;
  fanHub.parent = fanRotor;
  fanHub.rotation.z = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const bar = kit.box(`junction.machine.fanbar.${i}`, 0.008, 0.012, 0.28, mats.steel, scene);
    bar.parent = machine;
    bar.position = new Vector3(0.435, -0.12 + (i - 1) * 0.09, 0);
  }
  for (const [fy, stag] of [
    [0.06, "t"],
    [-0.3, "b"],
  ] as const) {
    const rim = kit.box(`junction.machine.fanrim.${stag}`, 0.008, 0.03, 0.34, mats.steel, scene);
    rim.parent = machine;
    rim.position = new Vector3(0.43, -0.12 + fy, 0);
  }
  // top conduit stubs — it feeds upward into the tray run
  for (const [sz, stag] of machineStubOffsets) {
    const stub = kit.box(`junction.machine.stub.${stag}`, 0.05, 0.75, 0.05, mats.steel, scene);
    stub.parent = machine;
    stub.position = new Vector3(0.2, 1.3, sz);
  }

  // ─── doorway.extra: hidden lit room behind right wall at z≈37 ────
  // Disabled in baseline; the anomaly enables it. Its doorway opening
  // overlaps a wall panel region (wall.right.2 stays solid — the anomaly
  // also swaps that panel off).
  const extraRoom = new TransformNode("anomaly.doorway.room", scene);
  extraRoom.parent = root;
  const roomZ = 37;
  const roomW = 2.6; // depth into +x
  const roomD = 3.2; // along z
  const rw = kit.box("anomaly.room.floor", roomW, 0.1, roomD, mats.concrete, scene, extraRoom);
  rw.position = new Vector3(C.xHalf + roomW / 2, -0.05, roomZ);
  const rceil = kit.box("anomaly.room.ceil", roomW, 0.1, roomD, mats.ceiling, scene, extraRoom);
  rceil.position = new Vector3(C.xHalf + roomW / 2, C.height + 0.05, roomZ);
  for (const dz of [-roomD / 2, roomD / 2]) {
    const wall = kit.box(`anomaly.room.wall.${dz}`, roomW, C.height, 0.1, mats.wallPanel, scene, extraRoom);
    wall.position = new Vector3(C.xHalf + roomW / 2, C.height / 2, roomZ + dz);
  }
  const backWall = kit.box("anomaly.room.back", 0.1, C.height, roomD, mats.anomalousRoom, scene, extraRoom);
  backWall.position = new Vector3(C.xHalf + roomW, C.height / 2, roomZ);
  // doorway frame on the corridor wall
  const dframe = new TransformNode("anomaly.doorway.frame", scene);
  dframe.parent = extraRoom;
  const doorW = 1.1;
  const post0 = kit.box("anomaly.doorway.post0", 0.14, C.height, 0.18, mats.steel, scene, dframe);
  post0.position = new Vector3(C.xHalf, C.height / 2, roomZ - doorW / 2 - 0.07);
  const post1 = kit.box("anomaly.doorway.post1", 0.14, C.height, 0.18, mats.steel, scene, dframe);
  post1.position = new Vector3(C.xHalf, C.height / 2, roomZ + doorW / 2 + 0.07);
  const lintel2 = kit.box(
    "anomaly.doorway.lintel",
    0.14,
    C.height - 2.2,
    doorW + 0.28,
    mats.steel,
    scene,
    dframe,
  );
  lintel2.position = new Vector3(C.xHalf, 2.2 + (C.height - 2.2) / 2, roomZ);
  // faint interior shelf so the room reads as "used"
  const shelf = kit.box("anomaly.room.shelf", 0.4, 1.6, 1.8, mats.steel, scene, extraRoom);
  shelf.position = new Vector3(C.xHalf + roomW - 0.25, 0.8, roomZ);
  extraRoom.setEnabled(false);

  const spill = new PointLight("anomaly.doorway.spill", new Vector3(C.xHalf - 0.6, 1.9, roomZ), scene);
  spill.diffuse = new Color3(1.0, 0.85, 0.62);
  spill.intensity = 0.0; // anomaly raises it
  spill.range = 9;

  // ─── depth.mismatch — a service door on the east wall at z≈46 opens
  // onto a gallery that recedes ~12 m into the wall (the building is
  // only so thick — the depth is impossible) ───
  const depthRoom = new TransformNode("anomaly.depth.room", scene);
  depthRoom.parent = root;
  const dRoomZ = 46;
  const dDepth = 12;
  const dW = 2.4;
  const df = kit.box("anomaly.depth.floor", dDepth, 0.1, dW, mats.concrete, scene, depthRoom);
  df.position = new Vector3(C.xHalf + dDepth / 2, -0.05, dRoomZ);
  const dc = kit.box("anomaly.depth.ceil", dDepth, 0.1, dW, mats.ceiling, scene, depthRoom);
  dc.position = new Vector3(C.xHalf + dDepth / 2, C.height + 0.05, dRoomZ);
  for (const dz of [-dW / 2, dW / 2]) {
    const w = kit.box(`anomaly.depth.wall.${dz}`, dDepth, C.height, 0.1, mats.wallPanel, scene, depthRoom);
    w.position = new Vector3(C.xHalf + dDepth / 2, C.height / 2, dRoomZ + dz);
  }
  // receding pilaster ribs — the depth rhythm that sells the distance
  for (let i = 1; i <= 3; i++) {
    for (const dz of [-dW / 2 + 0.12, dW / 2 - 0.12]) {
      const rib = kit.box(`anomaly.depth.rib.${i}.${dz}`, 0.18, C.height, 0.24, mats.steel, scene, depthRoom);
      rib.position = new Vector3(C.xHalf + i * 3, C.height / 2, dRoomZ + dz);
    }
  }
  // far end: a lit doorway silhouette — the room resolves as "somewhere else"
  const dBack = kit.box("anomaly.depth.back", 0.1, C.height, dW, mats.wallPanel, scene, depthRoom);
  dBack.position = new Vector3(C.xHalf + dDepth, C.height / 2, dRoomZ);
  const dFar = kit.box("anomaly.depth.fardoor", 0.06, 2.2, 1.0, mats.trofferDim, scene, depthRoom);
  dFar.position = new Vector3(C.xHalf + dDepth - 0.08, 1.1, dRoomZ);
  const dGlow = new PointLight(
    "anomaly.depth.farglow",
    new Vector3(C.xHalf + dDepth - 0.5, 1.8, dRoomZ),
    scene,
  );
  dGlow.diffuse = new Color3(1.0, 0.8, 0.55);
  dGlow.intensity = 2.4;
  dGlow.range = 10;
  depthRoom.setEnabled(false);

  const depthSpill = new PointLight("anomaly.depth.spill", new Vector3(C.xHalf - 0.6, 1.9, dRoomZ), scene);
  depthSpill.diffuse = new Color3(1.0, 0.85, 0.62);
  depthSpill.intensity = 0.0;
  depthSpill.range = 9;

  // ─── clinic intake room — a lit alcove BEHIND the shuttered counter,
  // kept disabled until clinic.staffed swaps wall.left.2 for stubs and
  // rolls the shutter up. The room cannot exist; that is the anomaly. ─
  const clinicRoom = new TransformNode("anomaly.clinic.room", scene);
  clinicRoom.parent = root;
  {
    // interior reuses the corridor's own textured PBRs — same institution
    // inside and out, and proven under the zone lighting that spills
    // through the window (flat pale StandardMaterials bloom to white here)
    const clinicWall = mats.wallPanel;
    const clinicFloor = mats.concrete;
    const cx1 = -C.xHalf + 0.02;
    const cx0 = cx1 - 1.54;
    const cz0 = 34.9;
    const cz1 = 39.1;
    const cm = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      m: Material = clinicWall,
    ) => {
      const b = kit.box(name, w, h, d, m, scene, clinicRoom);
      b.position = new Vector3(x, y, z);
      return b;
    };
    cm(
      "anomaly.clinic.floor",
      cx1 - cx0 + 0.12,
      0.08,
      cz1 - cz0 + 0.12,
      (cx0 + cx1) / 2,
      -0.02,
      37,
      clinicFloor,
    );
    cm(
      "anomaly.clinic.ceil",
      cx1 - cx0 + 0.12,
      0.08,
      cz1 - cz0 + 0.12,
      (cx0 + cx1) / 2,
      2.94,
      37,
      clinicFloor,
    );
    cm("anomaly.clinic.back", 0.08, 3.0, cz1 - cz0 + 0.12, cx0 - 0.02, 1.5, 37);
    cm("anomaly.clinic.side.0", cx1 - cx0 + 0.12, 3.0, 0.08, (cx0 + cx1) / 2, 1.5, cz0 - 0.02);
    cm("anomaly.clinic.side.1", cx1 - cx0 + 0.12, 3.0, 0.08, (cx0 + cx1) / 2, 1.5, cz1 + 0.02);
    // desk against the back wall — the workstation the figure faces
    cm("anomaly.clinic.desk", 0.5, 0.78, 1.7, cx0 + 0.35, 0.39, 37, galEnamel);
    cm("anomaly.clinic.desklamp", 0.06, 0.28, 0.06, cx0 + 0.3, 0.92, 37.55, mats.steel);
    cm("anomaly.clinic.lampshade", 0.18, 0.07, 0.12, cx0 + 0.3, 1.08, 37.55, mats.trofferDim);
    // shelving + boxed stores on the south side
    cm("anomaly.clinic.shelf", 0.28, 0.04, 1.4, cx0 + 0.8, 1.8, cz1 - 0.45, galEnamel);
    for (let i = 0; i < 3; i++) {
      cm(
        `anomaly.clinic.box.${i}`,
        0.2,
        0.16 + i * 0.02,
        0.3,
        cx0 + 0.8,
        1.9 + i * 0.02,
        cz1 - 0.85 + i * 0.4,
        clinicFloor,
      );
    }
    // half-drawn screen partition near the north corner
    cm("anomaly.clinic.screen", 0.05, 1.7, 0.9, cx0 + 1.05, 0.85, cz0 + 0.55, galEnamel);
    // ceiling troffer shell — clinicLamp does the real work
    const ct = cm("anomaly.clinic.troffer", 0.5, 0.04, 1.2, cx0 + 0.82, 2.9, 37);
    ct.material = mats.trofferLit;
    // the seated figure — same primitive anatomy as the gallery sitter,
    // facing the desk (-x): its back to the shuttered window
    const fm = mats.rubber;
    cm("anomaly.clinic.torso", 0.2, 0.62, 0.32, cx0 + 0.6, 0.78, 37, fm);
    cm("anomaly.clinic.shoulders", 0.22, 0.11, 0.42, cx0 + 0.6, 1.06, 37, fm);
    cm("anomaly.clinic.thighs", 0.5, 0.14, 0.2, cx0 + 0.37, 0.5, 37, fm);
    cm("anomaly.clinic.shins", 0.12, 0.45, 0.18, cx0 + 0.22, 0.22, 37, fm);
    cm("anomaly.clinic.arm.0", 0.34, 0.09, 0.1, cx0 + 0.47, 0.86, 36.83, fm);
    cm("anomaly.clinic.arm.1", 0.34, 0.09, 0.1, cx0 + 0.47, 0.86, 37.17, fm);
    const cskull = CreateSphere("anomaly.clinic.head", { diameter: 0.19, segments: 10 }, scene);
    cskull.material = fm;
    cskull.scaling = new Vector3(0.95, 1.35, 1);
    cskull.position = new Vector3(cx0 + 0.6, 1.26, 37);
    cskull.parent = clinicRoom;
  }
  clinicRoom.setEnabled(false);
  const clinicLamp = new PointLight("anomaly.clinic.lamp", new Vector3(-C.xHalf - 0.35, 1.95, 37.2), scene);
  clinicLamp.diffuse = new Color3(0.95, 0.9, 0.72);
  clinicLamp.intensity = 0.0;
  clinicLamp.range = 3.4;
  zones.find((z) => z.name === "clinic")?.extraLights.push(clinicLamp);

  // ─── service.stairwell — a lit stair throat behind the z≈15.5 service
  // door that cannot exist behind a 0.12 m wall. Prebuilt disabled like
  // depthRoom/clinicAlcove; the anomaly shows it with the leaf swung in.
  const serviceStair = new TransformNode("anomaly.stair.room", scene);
  serviceStair.parent = root;
  {
    const sm = (
      name: string,
      w: number,
      h: number,
      d: number,
      x: number,
      y: number,
      z: number,
      mat: Material = mats.concrete,
    ) => {
      const b = kit.box(name, w, h, d, mat, scene, serviceStair);
      b.position = new Vector3(x, y, z);
      return b;
    };
    // warm incandescent — the stairwell does not run on corridor current
    const stairBulbMat = new StandardMaterial("mat.stairbulb", scene);
    stairBulbMat.diffuseColor = new Color3(0.35, 0.26, 0.14);
    stairBulbMat.emissiveColor = new Color3(0.85, 0.6, 0.28);
    const stairSlitMat = new StandardMaterial("mat.stairslit", scene);
    stairSlitMat.diffuseColor = new Color3(0.4, 0.24, 0.08);
    stairSlitMat.emissiveColor = new Color3(1.0, 0.62, 0.22);
    // Landing at corridor floor level, then a straight flight down (+x).
    // The 270 mm going and 180 mm rise follow the 2R + G = 630 mm stair
    // comfort rule; adjacent tread solids meet cleanly instead of overlapping.
    sm("anomaly.stair.landing", 0.9, 0.1, 1.3, 2.24, -0.05, 15.5);
    const stairCount = 9;
    const stairRun = 0.27;
    const stairRise = 0.18;
    const stairStartX = 2.75;
    const stairWidth = 1.2;
    const stairNosingParts: kit.BoxPart[] = [];
    for (let i = 0; i < stairCount; i++) {
      const stepX = stairStartX + i * stairRun;
      const treadY = -(i + 1) * stairRise;
      sm(`anomaly.stair.step.${i}`, stairRun, 0.3, stairWidth, stepX, treadY - 0.15, 15.5);
      stairNosingParts.push({
        x: stepX + stairRun / 2 - 0.02,
        y: treadY + 0.006,
        z: 15.5,
        w: 0.04,
        h: 0.012,
        d: stairWidth - 0.08,
      });
    }
    kit.boxBatch("anomaly.stair.nosing", stairNosingParts, mats.rubber, scene, serviceStair);
    sm("anomaly.stair.bottom", 0.7, 0.1, 1.3, 5.0, -1.67, 15.5);
    // end wall + the far door with light living under it — it continues
    sm("anomaly.stair.endwall", 0.12, 4.6, 1.5, 5.35, 0.42, 15.5);
    sm("anomaly.stair.fardoor", 0.08, 1.9, 0.72, 5.27, -0.73, 15.5, mats.rubber);
    sm("anomaly.stair.farslit", 0.03, 0.05, 0.6, 5.21, -1.66, 15.5, stairSlitMat);
    // side walls close the throat; heights reach the landing ceiling
    sm("anomaly.stair.wall.0", 3.7, 4.7, 0.12, 3.6, 0.48, 14.85);
    sm("anomaly.stair.wall.1", 3.7, 4.7, 0.12, 3.6, 0.48, 16.15);
    sm("anomaly.stair.above", 0.1, 0.6, 1.3, 1.95, 2.4, 15.5);
    sm("anomaly.stair.ceil", 0.95, 0.08, 1.3, 2.24, 2.66, 15.5);
    const soffit = sm("anomaly.stair.soffit", 2.75, 0.08, 1.3, 3.75, 1.82, 15.5);
    soffit.rotation.z = -0.658;
    // reveal liners filling the cut wall's raw edges
    sm("anomaly.stair.reveal.0", 0.24, 2.2, 0.06, 1.86, 1.1, 15.01);
    sm("anomaly.stair.reveal.1", 0.24, 2.2, 0.06, 1.86, 1.1, 15.99);
    // Tubular handrail sits 900 mm above the tread nosings. Posts land on
    // the first, middle, and last risers instead of passing beside the rail.
    const railRun = stairRun * (stairCount - 1);
    const railRise = stairRise * (stairCount - 1);
    const railLength = Math.hypot(railRun, railRise);
    const railAngle = Math.atan2(railRun, railRise);
    // Keep the rail on the far side of the flight, clear of the door leaf's
    // swing envelope and the service door's north jamb.
    const railSideZ = 15.62;
    const rail = CreateCylinder(
      "anomaly.stair.rail",
      { height: railLength, diameter: 0.045, tessellation: 12 },
      scene,
    );
    rail.material = mats.steel;
    rail.parent = serviceStair;
    rail.position = new Vector3(
      stairStartX + railRun / 2,
      (-stairRise - stairCount * stairRise) / 2 + 0.9,
      railSideZ,
    );
    rail.rotation.z = railAngle;
    for (const i of [0, Math.floor((stairCount - 1) / 2), stairCount - 1]) {
      const treadY = -(i + 1) * stairRise;
      const post = sm(
        `anomaly.stair.railpost.${i}`,
        0.045,
        0.9,
        0.045,
        stairStartX + i * stairRun,
        treadY + 0.45,
        railSideZ,
        mats.steel,
      );
      post.isPickable = false;
    }
    // the hanging bulb over the landing — pull cord and all
    sm("anomaly.stair.cage", 0.14, 0.05, 0.14, 2.24, 2.56, 15.5, mats.steel);
    sm("anomaly.stair.cord", 0.015, 0.22, 0.015, 2.24, 2.42, 15.5, mats.steel);
    sm("anomaly.stair.bulb", 0.075, 0.1, 0.075, 2.24, 2.46, 15.5, stairBulbMat);
  }
  serviceStair.position.x = C.xHalf - 1.8;
  serviceStair.setEnabled(false);
  const serviceStairLamp = new PointLight(
    "anomaly.stair.lamp",
    new Vector3(C.xHalf + 0.4, 2.25, 15.5),
    scene,
  );
  serviceStairLamp.diffuse = new Color3(1.0, 0.72, 0.38);
  serviceStairLamp.intensity = 0.0;
  serviceStairLamp.range = 4.8;

  // condensation patch on the glass gallery (footsteps.extra visual cue)
  const condensation = kit.plane("anomaly.condensation", 1.6, 1.6, mats.condensation, scene, root);
  // Place the animated fog over the darker cabinet bay, where its soft edge
  // and droplets remain legible through the glazing without a bright backing.
  condensation.position = new Vector3(C.xHalf - 0.04, 1.6, 24.5);
  condensation.rotation.y = -Math.PI / 2;
  condensation.alphaIndex = 1;
  condensation.isVisible = false;
  registry.register("anomaly.condensation", condensation);

  // ─── airlocks ────────────────────────────────────────────────────
  const northDoor = buildAirlock("north", scene, mats, registry, root, colliders);
  const southDoor = buildAirlock("south", scene, mats, registry, root, colliders);

  // corridor end caps so you can't slip past the airlock frames
  for (const z of [0, 55]) {
    const headerTop = kit.box(`endcap.${z}`, C.xHalf * 2 + 0.24, 0.35, 0.14, mats.wallPanel, scene, root);
    headerTop.position = new Vector3(0, C.height - 0.175, z);
  }

  const scatter = buildScatter(scene, root, mats, runSeed, registry);
  const ambientWalker = buildAmbientWalker(scene, root, mats, registry);
  ambientWalker.reset();
  const commuter = buildCommuter(scene, root, mats, registry);
  commuter.reset(true);
  buildFixtures(scene, root, mats, registry);
  mergeStaticDressing(root);

  return {
    root,
    registry,
    materials: mats,
    textures: tex,
    colliders,
    doors: { northInner: northDoor, southInner: southDoor },
    zones,
    hemi,
    extraRoom,
    extraRoomSpill: spill,
    depthRoom,
    depthSpill,
    clinicAlcove: clinicRoom,
    clinicLamp,
    serviceStair,
    serviceStairLamp,
    condensationPatch: condensation,
    scatter,
    ambientWalker,
    commuter,
    dust: null,
    fanSpeed: 1,
    update(dt: number): void {
      const rotor = registry.get("junction.machine.fan");
      rotor.rotation.x += dt * 7.5 * this.fanSpeed;
    },
    clock: {
      hourPivot: registry.get("clock.hour.pivot") as TransformNode,
      minutePivot: registry.get("clock.minute.pivot") as TransformNode,
      face: registry.mesh("clock.face"),
    },
    anchors: {
      clock: new Vector3(-C.xHalf + 0.1, 2.52, 24),
      junctionMachine: new Vector3(-C.xHalf + 0.45, 1.4, 47.5),
      vents: [new Vector3(-1.7, 2.9, 8), new Vector3(1.7, 2.9, 37.8), new Vector3(-1.7, 2.9, 50)],
      troffers: [new Vector3(0, 2.95, 12), new Vector3(0, 2.95, 28), new Vector3(0, 2.95, 45)],
      paHorns: [new Vector3(C.xHalf - 0.05, 2.5, 12.2), new Vector3(-C.xHalf + 0.05, 2.5, 40.5)],
      vend: new Vector3(C.xHalf - 0.36, 1.1, 41.5),
    },
  };
}
