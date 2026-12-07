/**
 * Modular kit primitives: repeatable manufactured parts on the 600 mm grid.
 * Everything returns meshes parented to a given node; colliders are separate
 * invisible geometry (never render meshes) so visual edits can't break
 * navigation.
 */
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Material } from "@babylonjs/core/Materials/material";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { MaterialSet } from "../materials/library";
import type { WorldRegistry } from "../registry";

export function box(
  name: string,
  w: number,
  h: number,
  d: number,
  material: Material,
  scene: Scene,
  parent?: TransformNode,
): AbstractMesh {
  const m = CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.material = material;
  if (parent) m.parent = parent;
  return m;
}

export interface BoxPart {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  /** Optional UV crop shared across the six faces of this box. */
  uvRect?: [u0: number, v0: number, u1: number, v1: number];
  /** Optional neutral vertex tint, useful for batchable manufactured variation. */
  tint?: [r: number, g: number, b: number];
  /** Skip hidden box faces by their signed axis. */
  omitFaces?: readonly ("+x" | "-x" | "+y" | "-y" | "+z" | "-z")[];
}

/** Batch simple axis-aligned box details into one local-space mesh. */
export function boxBatch(
  name: string,
  parts: readonly BoxPart[],
  material: Material,
  scene: Scene,
  parent: TransformNode,
): AbstractMesh {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let hasTint = false;
  for (const part of parts) {
    const hx = part.w / 2;
    const hy = part.h / 2;
    const hz = part.d / 2;
    const faces: { normal: [number, number, number]; corners: number[][] }[] = [
      {
        normal: [1, 0, 0],
        corners: [
          [hx, -hy, -hz],
          [hx, hy, -hz],
          [hx, hy, hz],
          [hx, -hy, hz],
        ],
      },
      {
        normal: [-1, 0, 0],
        corners: [
          [-hx, -hy, hz],
          [-hx, hy, hz],
          [-hx, hy, -hz],
          [-hx, -hy, -hz],
        ],
      },
      {
        normal: [0, 1, 0],
        corners: [
          [-hx, hy, hz],
          [hx, hy, hz],
          [hx, hy, -hz],
          [-hx, hy, -hz],
        ],
      },
      {
        normal: [0, -1, 0],
        corners: [
          [-hx, -hy, -hz],
          [hx, -hy, -hz],
          [hx, -hy, hz],
          [-hx, -hy, hz],
        ],
      },
      {
        normal: [0, 0, 1],
        corners: [
          [-hx, -hy, hz],
          [hx, -hy, hz],
          [hx, hy, hz],
          [-hx, hy, hz],
        ],
      },
      {
        normal: [0, 0, -1],
        corners: [
          [hx, -hy, -hz],
          [-hx, -hy, -hz],
          [-hx, hy, -hz],
          [hx, hy, -hz],
        ],
      },
    ];
    const [u0, v0, u1, v1] = part.uvRect ?? [0, 0, 1, 1];
    const faceNames = ["+x", "-x", "+y", "-y", "+z", "-z"] as const;
    for (const [i, face] of faces.entries()) {
      if (part.omitFaces?.includes(faceNames[i]!)) continue;
      const start = positions.length / 3;
      for (const [x, y, z] of face.corners) {
        positions.push(part.x + x!, part.y + y!, part.z + z!);
        normals.push(...face.normal);
        if (part.tint) {
          hasTint = true;
          colors.push(part.tint[0], part.tint[1], part.tint[2], 1);
        } else {
          colors.push(1, 1, 1, 1);
        }
      }
      uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      // Babylon's left-handed front-face convention uses the reverse order
      // from the right-handed cross product. Match CreateBox so each face's
      // explicit outward normal and its visible side agree.
      indices.push(start, start + 2, start + 1, start, start + 3, start + 2);
    }
  }
  const mesh = new Mesh(name, scene);
  mesh.setVerticesData(VertexBuffer.PositionKind, positions);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals);
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
  if (hasTint) {
    mesh.setVerticesData(VertexBuffer.ColorKind, colors);
    mesh.useVertexColors = true;
  }
  mesh.setIndices(indices);
  mesh.material = material;
  mesh.parent = parent;
  return mesh;
}

/** Chunk a long run so offscreen sections are culled independently. */
export function boxBatchesAlongZ(
  name: string,
  parts: readonly BoxPart[],
  material: Material,
  scene: Scene,
  parent: TransformNode,
  sectionLength = 9,
): void {
  const sections = new Map<number, BoxPart[]>();
  for (const part of parts) {
    const section = Math.floor(part.z / sectionLength);
    const group = sections.get(section);
    if (group) group.push(part);
    else sections.set(section, [part]);
  }
  for (const [section, group] of sections) {
    const batch = boxBatch(`${name}.${section}`, group, material, scene, parent);
    batch.isPickable = false;
    batch.freezeWorldMatrix();
  }
}

/** Extruded sheet-metal profile with short 45-degree corner folds. */
export function chamferedPrismZ(
  name: string,
  width: number,
  height: number,
  depth: number,
  chamfer: number,
  material: Material,
  scene: Scene,
  parent?: TransformNode,
  closeStart = false,
  closeEnd = false,
): Mesh {
  const hx = width / 2;
  const hy = height / 2;
  const c = Math.min(chamfer, hx * 0.45, hy * 0.45);
  const outline: [number, number][] = [
    [-hx + c, -hy],
    [hx - c, -hy],
    [hx, -hy + c],
    [hx, hy - c],
    [hx - c, hy],
    [-hx + c, hy],
    [-hx, hy - c],
    [-hx, -hy + c],
  ];
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const halfDepth = depth / 2;

  for (let i = 0; i < outline.length; i++) {
    const a = outline[i]!;
    const b = outline[(i + 1) % outline.length]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const edgeLength = Math.hypot(dx, dy);
    const nx = dy / edgeLength;
    const ny = -dx / edgeLength;
    const base = positions.length / 3;
    positions.push(
      a[0],
      a[1],
      -halfDepth,
      b[0],
      b[1],
      -halfDepth,
      b[0],
      b[1],
      halfDepth,
      a[0],
      a[1],
      halfDepth,
    );
    for (let corner = 0; corner < 4; corner++) normals.push(nx, ny, 0);
    uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  const addEnd = (z: number, normalZ: -1 | 1): void => {
    const base = positions.length / 3;
    positions.push(0, 0, z);
    normals.push(0, 0, normalZ);
    uvs.push(0.5, 0.5);
    for (const [x, y] of outline) {
      positions.push(x, y, z);
      normals.push(0, 0, normalZ);
      uvs.push(0.5 + x / width, 0.5 + y / height);
    }
    for (let i = 0; i < outline.length; i++) {
      const current = base + 1 + i;
      const next = base + 1 + ((i + 1) % outline.length);
      if (normalZ < 0) indices.push(base, next, current);
      else indices.push(base, current, next);
    }
  };
  const endInset = Math.min(0.012, depth * 0.1);
  if (closeStart) addEnd(-halfDepth + endInset, -1);
  if (closeEnd) addEnd(halfDepth - endInset, 1);

  const mesh = new Mesh(name, scene);
  mesh.setVerticesData(VertexBuffer.PositionKind, positions);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals);
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
  mesh.setIndices(indices);
  mesh.material = material;
  if (parent) mesh.parent = parent;
  return mesh;
}

/** A real rounded-edge solid for close architectural pieces. The small
 * physical edge radius keeps manufactured parts from reading as molded. */
export function roundedBox(
  name: string,
  w: number,
  h: number,
  d: number,
  material: Material,
  scene: Scene,
  parent?: TransformNode,
  segments = 8,
): AbstractMesh {
  const half = [w / 2, h / 2, d / 2];
  const radius = Math.min(Math.min(w, h, d) * 0.06, 0.02);
  const core = half.map((v) => v - radius);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let axis = 0; axis < 3; axis++) {
    const uAxis = (axis + 1) % 3;
    const vAxis = (axis + 2) % 3;
    for (const sign of [-1, 1]) {
      const base = positions.length / 3;
      for (let v = 0; v <= segments; v++) {
        for (let u = 0; u <= segments; u++) {
          const p = [0, 0, 0];
          p[axis] = sign * half[axis]!;
          p[uAxis] = ((u / segments) * 2 - 1) * half[uAxis]!;
          p[vAxis] = ((v / segments) * 2 - 1) * half[vAxis]!;
          const q = p.map((n, i) => Math.max(-core[i]!, Math.min(core[i]!, n)));
          const delta = p.map((n, i) => n - q[i]!);
          const length = Math.hypot(...delta);
          const n = length > 0 ? delta.map((value) => value / length) : [0, 0, 0];
          const rounded = q.map((value, i) => value + n[i]! * radius);
          positions.push(rounded[0]!, rounded[1]!, rounded[2]!);
          if (length === 0) n[axis] = sign;
          normals.push(n[0]!, n[1]!, n[2]!);
          uvs.push(u / segments, v / segments);
        }
      }
      for (let v = 0; v < segments; v++) {
        for (let u = 0; u < segments; u++) {
          const a = base + v * (segments + 1) + u;
          const b = a + 1;
          const c = a + segments + 1;
          const e = c + 1;
          // Babylon's default scene is left-handed, so mesh front faces use
          // the opposite winding from the cross-product order of these local
          // face grids. Keep the explicit outward normals above, but reverse
          // the RH index order or the visible shell gets culled and reads as
          // a black hollow block from some approaches.
          if (sign > 0) indices.push(a, c, b, b, c, e);
          else indices.push(a, b, c, b, e, c);
        }
      }
    }
  }

  const mesh = new Mesh(name, scene);
  mesh.setVerticesData(VertexBuffer.PositionKind, positions);
  mesh.setVerticesData(VertexBuffer.NormalKind, normals);
  mesh.setVerticesData(VertexBuffer.UVKind, uvs);
  mesh.setIndices(indices);
  mesh.material = material;
  if (parent) mesh.parent = parent;
  return mesh;
}

export function collider(
  name: string,
  w: number,
  h: number,
  d: number,
  pos: Vector3,
  scene: Scene,
  parent?: TransformNode,
): AbstractMesh {
  const m = CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.position = pos;
  m.isVisible = false; // collision only — still participates in checkCollisions
  m.checkCollisions = true;
  if (parent) m.parent = parent;
  return m;
}

export function plane(
  name: string,
  w: number,
  h: number,
  material: Material,
  scene: Scene,
  parent?: TransformNode,
): AbstractMesh {
  const m = CreatePlane(name, { width: w, height: h }, scene);
  m.material = material;
  if (parent) m.parent = parent;
  return m;
}

/** A wall run of panel modules between z0..z1 on side x (±). */
export function wallRun(
  name: string,
  x: number,
  z0: number,
  z1: number,
  height: number,
  material: Material,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): AbstractMesh {
  const len = z1 - z0;
  const m = box(name, 0.12, height, len, material, scene, parent);
  m.position = new Vector3(x, height / 2, z0 + len / 2);
  registry.register(name, m);
  return m;
}

/** Recessed troffer: emissive diffuser in a steel frame. */
export function troffer(
  name: string,
  material: Material,
  louverMaterial: Material,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): AbstractMesh {
  const frame = box(`${name}.frame`, 1.2, 0.06, 0.6, frameMat(), scene, parent);
  const diffuser = box(name, 1.1, 0.04, 0.5, material, scene, parent);
  diffuser.position.y = -0.045;
  diffuser.parent = frame;
  // Recessed anti-glare cell grid: 70 mm longitudinal pitch, with the
  // aluminum fins standing visibly below the diffuser instead of z-fighting
  // against its luminous lower face. These static details merge by material.
  for (let i = 0; i < 15; i++) {
    const louver = box(`dress.troffer.louver.${name}.${i}`, 0.004, 0.018, 0.48, louverMaterial, scene, frame);
    louver.position = new Vector3(-0.49 + i * 0.07, -0.079, 0);
  }
  for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) {
    const crossBrace = box(
      `dress.troffer.louver.${name}.cross.${z}`,
      1.08,
      0.014,
      0.006,
      louverMaterial,
      scene,
      frame,
    );
    crossBrace.position = new Vector3(0, -0.079, z);
  }
  registry.register(name, diffuser);
  return frame;
}

let _frameMat: Material | null = null;
function frameMat(): Material {
  // Steel frames share the library steel; late-bound to avoid import cycles.
  if (!_frameMat) throw new Error("frameMat not initialized");
  return _frameMat;
}
export function setFrameMaterial(m: Material): void {
  _frameMat = m;
}

/** Sliding door: two steel halves that part along x. Returns both panels. */
export function slidingDoor(
  name: string,
  width: number,
  height: number,
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): { left: AbstractMesh; right: AbstractMesh; frame: TransformNode } {
  const frame = new TransformNode(`${name}.frame`, scene);
  frame.parent = parent;
  const halfW = width / 2;
  const left = roundedBox(`${name}.L`, halfW, height, 0.1, mats.door, scene, frame);
  left.position = new Vector3(-halfW / 2, height / 2, 0);
  const right = roundedBox(`${name}.R`, halfW, height, 0.1, mats.door, scene, frame);
  right.position = new Vector3(halfW / 2, height / 2, 0);
  // lintel above the opening
  const lintel = roundedBox(`${name}.lintel`, width + 0.2, 0.35, 0.14, mats.steel, scene, frame);
  lintel.position = new Vector3(0, height + 0.17, 0);
  const jambL = roundedBox(`${name}.jambL`, 0.12, height, 0.14, mats.steel, scene, frame);
  jambL.position = new Vector3(-width / 2 - 0.06, height / 2, 0);
  const jambR = roundedBox(`${name}.jambR`, 0.12, height, 0.14, mats.steel, scene, frame);
  jambR.position = new Vector3(width / 2 + 0.06, height / 2, 0);
  registry.register(`${name}.L`, left);
  registry.register(`${name}.R`, right);
  return { left, right, frame };
}

/** Hanging double-sided wayfinding sign. */
export function hangingSign(
  specId: string,
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
  ceilingY: number,
): AbstractMesh {
  const mat = mats.sign.get(specId);
  if (!mat) throw new Error(`missing sign material: ${specId}`);
  const panel = roundedBox(`sign.${specId}`, 1.6, 0.5, 0.05, mat, scene, parent);
  panel.position.y = ceilingY - 0.45;
  const rod = box(`sign.${specId}.rod`, 0.03, 0.25, 0.03, mats.steel, scene, parent);
  rod.position = new Vector3(panel.position.x, ceilingY - 0.12, panel.position.z);
  registry.register(`sign.${specId}`, panel);
  // readable back face — the box's rear face mirrors the texture, which in
  // this game reads as a false anomaly; cover it with a correctly
  // oriented plate that rides the panel's anomalies
  const back = plane(`sign.${specId}.back`, 1.55, 0.45, mat, scene);
  back.parent = panel;
  back.position = new Vector3(0, 0, 0.03);
  back.rotation.y = Math.PI;
  return panel;
}

/** Flat wall-mounted sign plate. */
export function wallSign(
  specId: string,
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
  w = 1.2,
  h = 0.38,
): AbstractMesh {
  const mat = mats.sign.get(specId);
  if (!mat) throw new Error(`missing sign material: ${specId}`);
  const p = plane(`sign.${specId}`, w, h, mat, scene, parent);
  const mountParts: BoxPart[] = [
    { x: 0, y: h / 2 + 0.02, z: -0.0175, w: w + 0.08, h: 0.04, d: 0.035 },
    { x: 0, y: -h / 2 - 0.02, z: -0.0175, w: w + 0.08, h: 0.04, d: 0.035 },
    { x: w / 2 + 0.02, y: 0, z: -0.0175, w: 0.04, h, d: 0.035 },
    { x: -w / 2 - 0.02, y: 0, z: -0.0175, w: 0.04, h, d: 0.035 },
  ];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      mountParts.push({
        x: sx * (w / 2 + 0.025),
        y: sy * (h / 2 + 0.025),
        z: 0.018,
        w: 0.028,
        h: 0.028,
        d: 0.04,
      });
      mountParts.push({
        x: sx * (w / 2 + 0.02),
        y: sy * (h / 2 + 0.02),
        z: -0.034,
        w: 0.014,
        h: 0.014,
        d: 0.01,
      });
    }
  }
  boxBatch(`sign.mount.${specId}`, mountParts, mats.steel, scene, p);
  registry.register(`sign.${specId}`, p);
  return p;
}

/** The analog master clock: face + two hands as thin boxes on pivots. */
export function clock(
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): { face: AbstractMesh; hourPivot: TransformNode; minutePivot: TransformNode } {
  const root = new TransformNode("clock", scene);
  root.parent = parent;
  const face = CreateDisc("clock.face", { radius: 0.28, tessellation: 48 }, scene);
  face.material = mats.clockFace;
  face.parent = root;
  const rim = CreateTorus("clock.rim", { diameter: 0.58, thickness: 0.03, tessellation: 48 }, scene);
  rim.material = mats.steel;
  rim.parent = root;

  const hourPivot = new TransformNode("clock.hour.pivot", scene);
  hourPivot.parent = root;
  const hourHand = box("clock.hour", 0.025, 0.14, 0.008, mats.clockHand, scene, hourPivot);
  hourHand.position.y = 0.07;
  const minutePivot = new TransformNode("clock.minute.pivot", scene);
  minutePivot.parent = root;
  const minuteHand = box("clock.minute", 0.018, 0.21, 0.008, mats.clockHand, scene, minutePivot);
  minuteHand.position.y = 0.105;
  const pin = CreateCylinder("clock.pin", { diameter: 0.03, height: 0.02, tessellation: 24 }, scene);
  pin.rotation.x = Math.PI / 2;
  pin.material = mats.steel;
  pin.parent = root;

  registry.register("clock.face", face);
  registry.register("clock.hour.pivot", hourPivot);
  registry.register("clock.minute.pivot", minutePivot);
  return { face, hourPivot, minutePivot };
}

/** Slatted bench — deliberately countable slats (prop.count bait). */
export function bench(
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
  name = "bench",
): TransformNode {
  const root = new TransformNode(name, scene);
  root.parent = parent;
  const contact = plane(`${name}.contactShadow`, 0.92, 2.15, mats.contactShadow, scene, root);
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.007;
  const slats = 5;
  for (let i = 0; i < slats; i++) {
    const slat = roundedBox(`${name}.slat.${i}`, 0.09, 0.04, 1.8, mats.steel, scene, root, 5);
    slat.position = new Vector3(-0.24 + i * 0.12, 0.45, 0);
    registry.register(`${name}.slat.${i}`, slat);
  }
  // Welded transverse end frames hold the seat along the wall. Their rear
  // uprights continue into three backrest slats, with rubber feet and two
  // longitudinal stringers below the seat.
  for (const z of [-0.72, 0.72]) {
    for (const x of [-0.22, 0.22]) {
      const leg = box(`${name}.frame.leg.${x}.${z}`, 0.026, 0.39, 0.026, mats.steel, scene, root);
      leg.position = new Vector3(x, 0.225, z);
      const foot = roundedBox(`${name}.frame.foot.${x}.${z}`, 0.07, 0.025, 0.09, mats.rubber, scene, root, 3);
      foot.position = new Vector3(x, 0.025, z);
    }
    const endRail = box(`${name}.frame.end.${z}`, 0.5, 0.026, 0.026, mats.steel, scene, root);
    endRail.position = new Vector3(0, 0.405, z);
    const backPost = box(`${name}.frame.backpost.${z}`, 0.026, 0.77, 0.026, mats.steel, scene, root);
    backPost.position = new Vector3(-0.22, 0.79, z);
  }
  for (const x of [-0.2, 0.2]) {
    const stringer = box(`${name}.frame.stringer.${x}`, 0.03, 0.03, 1.42, mats.steel, scene, root);
    stringer.position = new Vector3(x, 0.39, 0);
  }
  for (const y of [0.7, 0.89, 1.08]) {
    const backSlat = roundedBox(`${name}.back.${y}`, 0.045, 0.045, 1.8, mats.steel, scene, root, 4);
    backSlat.position = new Vector3(-0.22, y, 0);
  }
  collider(`${name}.col`, 0.7, 1.25, 1.9, new Vector3(0, 0.625, 0), scene, root);
  registry.register(name, root);
  return root;
}

/** Wall fire cabinet — the prop.displaced reference object. */
export function fireCabinet(
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): AbstractMesh {
  // surface-mount cabinet: 0.18 deep off the wall, 0.5 wide along it —
  // corridor-facing front (was a protruding column pre-fix)
  const body = roundedBox("fireCabinet", 0.18, 0.65, 0.5, mats.cabinetRed, scene, parent);
  registry.register("fireCabinet", body);
  return body;
}

/** Dome CCTV camera watching down the corridor. */
export function cctv(
  name: string,
  mats: MaterialSet,
  scene: Scene,
  parent: TransformNode,
  registry: WorldRegistry,
): TransformNode {
  const root = new TransformNode(name, scene);
  root.parent = parent;
  const dome = CreateSphere(`${name}.dome`, { diameter: 0.16, segments: 12 }, scene);
  dome.material = mats.rubber;
  dome.parent = root;
  dome.scaling.y = 0.7;
  // lens glint on the dome's forward edge — makes the watch direction readable
  const lens = CreateDisc(`${name}.lens`, { radius: 0.025, tessellation: 16 }, scene);
  lens.material = mats.cabinetRed;
  lens.parent = root;
  lens.position = new Vector3(0, -0.03, 0.078);
  const mount = box(`${name}.mount`, 0.05, 0.12, 0.05, mats.steel, scene, root);
  mount.position.y = 0.1;
  registry.register(name, root);
  return root;
}
