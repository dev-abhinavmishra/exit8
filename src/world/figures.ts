/**
 * Shared humanoid figure builder. Every person in the corridor — the
 * ambient inspector, his crowd twin, the watchers, the south figure —
 * comes from here so bodies read as PEOPLE, not stacked slabs:
 * shoes, trouser legs on hip pivots, a tapered coat with collar and
 * lapels, arms that taper sleeve→hand, and a real head — squashed
 * sphere skull, hair cap, and a drawn face plate.
 *
 * The "silhouette" kind keeps the same anatomy in one featureless
 * material: a watcher that has a body's outline is scarier than a
 * box, and its blank head is the point.
 *
 * Pivot names carry ".hip." / ".arm." — walker.crowd clones the
 * inspector via instantiateHierarchy and finds limb pivots by that
 * substring. Do not rename.
 */
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCapsule } from "@babylonjs/core/Meshes/Builders/capsuleBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Material } from "@babylonjs/core/Materials/material";
import type { Scene } from "@babylonjs/core/scene";

export interface Figure {
  root: TransformNode;
  /** head pivot at neck height — stare-drift and head-tilt hook */
  headPivot: TransformNode;
  /** leg pivots at hip height, [L, R] */
  hips: TransformNode[];
  knees: TransformNode[];
  /** arm pivots at shoulder height, [L, R] */
  arms: TransformNode[];
  elbows: TransformNode[];
  headMesh: AbstractMesh;
}

export interface FigureOpts {
  kind: "inspector" | "silhouette";
  civilian?: boolean;
  /** force every part to one material (emissive silhouettes etc.) */
  material?: Material;
  /** ~1.06 = the 1.9 m watcher build */
  heightScale?: number;
}

/**
 * Paint the inspector face onto a DynamicTexture. `blank` draws only
 * the skin gradient and cap-shadow band — the faceless-erasure anomaly
 * needs exactly the smooth leftover.
 */
export function drawFace(
  t: DynamicTexture,
  variant: "normal" | "blank" | "eyeless" | "grin" = "normal",
): void {
  const blank = variant === "blank";
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  const { width, height } = t.getSize();
  c.save();
  c.setTransform(width / 128, 0, 0, height / 160, 0, 0);
  // the plate's edges are transparent — an oval face region paints ON
  // the skull instead of reading as a slab floating proud of it
  c.clearRect(0, 0, 128, 160);
  const c2d = c as unknown as CanvasRenderingContext2D;
  // narrower, longer oval — a tired adult face, not a round minifig
  c2d.beginPath();
  c2d.ellipse(64, 80, 54, 78, 0, 0, Math.PI * 2);
  c2d.clip();
  // sallow institutional skin, pale under fluorescents, shadowing
  // toward the jaw and temples
  const skin = c.createLinearGradient(0, 0, 0, 160);
  skin.addColorStop(0, "#a08b78");
  skin.addColorStop(0.6, "#97816e");
  skin.addColorStop(1, "#74604f");
  c.fillStyle = skin;
  c.fillRect(0, 0, 128, 160);
  // cheek hollows — soft gray wash from temple to jaw = gaunt
  if (!blank) {
    const hollow = c.createLinearGradient(0, 84, 0, 134);
    hollow.addColorStop(0, "rgba(70,55,45,0)");
    hollow.addColorStop(0.5, "rgba(70,55,45,0.22)");
    hollow.addColorStop(1, "rgba(70,55,45,0.06)");
    c.fillStyle = hollow;
    c.beginPath();
    c2d.ellipse(30, 108, 18, 30, -0.25, 0, Math.PI * 2);
    c2d.fill();
    c.beginPath();
    c2d.ellipse(98, 108, 18, 30, 0.25, 0, Math.PI * 2);
    c2d.fill();
  }
  if (!blank) {
    // hairline — receding at the corners
    c.fillStyle = "#221a17";
    c.beginPath();
    c.moveTo(8, 34);
    c.quadraticCurveTo(64, 16, 120, 34);
    c.lineTo(120, 0);
    c.lineTo(8, 0);
    c.closePath();
    c.fill();
    // brows — thin, level, slightly down at the inner ends: tired
    // brow ridge — shadow above each brow, thin highlight below the
    // ridge: the forehead reads as a plane catching light
    const ridge = c.createLinearGradient(0, 48, 0, 62);
    ridge.addColorStop(0, "rgba(52,38,30,0)");
    ridge.addColorStop(1, "rgba(52,38,30,0.35)");
    c.fillStyle = ridge;
    c.fillRect(26, 48, 76, 14);
    c.fillStyle = "rgba(210,190,168,0.28)";
    c.fillRect(30, 62, 28, 3);
    c.fillRect(70, 62, 28, 3);
    c.strokeStyle = "#2b211c";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(32, 58);
    c.quadraticCurveTo(44, 55, 56, 57);
    c.moveTo(72, 57);
    c.quadraticCurveTo(84, 55, 96, 58);
    c.stroke();
    if (variant === "eyeless") {
      // sockets read deeper when the brow casts into them
      const soc = c.createLinearGradient(0, 56, 0, 74);
      soc.addColorStop(0, "rgba(28,19,14,0.5)");
      soc.addColorStop(1, "rgba(28,19,14,0)");
      c.fillStyle = soc;
      c.fillRect(22, 56, 84, 18);
    }
    for (const cx of [40, 88]) {
      if (variant === "eyeless") {
        // hollow sockets — the face keeps its shape, but where the
        // eyes should sit there is only dark set slightly too deep:
        // a wider shadow ring, then a near-black core
        c.fillStyle = "rgba(58,42,34,0.85)";
        c.beginPath();
        c2d.ellipse(cx, 66, 12.5, 7.5, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#0d0a08";
        c.beginPath();
        c2d.ellipse(cx, 66, 9, 5, 0, 0, Math.PI * 2);
        c.fill();
        // a wet-lower-lid hint keeps the sockets wet, not painted
        c.strokeStyle = "#5b4636";
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(cx - 8, 71);
        c.quadraticCurveTo(cx, 74.5, cx + 8, 71);
        c.stroke();
        continue;
      }
      // eyes — pale whites with a small dark iris read more human than
      // a solid almond, and the gaze carries across the corridor
      c.fillStyle = "#c9bfb0";
      c.beginPath();
      c2d.ellipse(cx, 66, 10, 4.5, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#171210";
      c.beginPath();
      c.arc(cx, 66.5, 3.4, 0, Math.PI * 2);
      c.fill();
      // upper lid crease + a heavy lid line = tired
      c.strokeStyle = "#4a382e";
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(cx - 10, 62);
      c.quadraticCurveTo(cx, 58.5, cx + 10, 62);
      c.stroke();
      // faint bag under the eye
      c.strokeStyle = "rgba(90,68,55,0.4)";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(cx - 8, 72);
      c.quadraticCurveTo(cx, 75, cx + 8, 72);
      c.stroke();
    }
  }
  // brim shadow — the service cap throws a soft band over the brow
  const shade = c.createLinearGradient(0, 26, 0, 66);
  shade.addColorStop(0, "rgba(20,14,12,0.55)");
  shade.addColorStop(1, "rgba(20,14,12,0)");
  c.fillStyle = shade;
  c.fillRect(0, 26, 128, 40);
  if (!blank) {
    // nose — ridge shadow + nostril hint
    c.strokeStyle = "#5b4537";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(64, 70);
    c.lineTo(62, 96);
    c.stroke();
    c.beginPath();
    c.moveTo(56, 98);
    c.quadraticCurveTo(64, 103, 72, 98);
    c.stroke();
    if (variant === "grin") {
      // the smile that shouldn't be on his face — corners climbing past
      // where a mouth ends, a pale teeth band inside
      c.fillStyle = "#cfc4b4";
      c2d.beginPath();
      c2d.moveTo(42, 112);
      c2d.quadraticCurveTo(64, 127, 86, 112);
      c2d.quadraticCurveTo(64, 121, 42, 112);
      c2d.fill();
      c.strokeStyle = "#241812";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(40, 111);
      c.quadraticCurveTo(64, 128, 88, 111);
      c.stroke();
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(40, 111);
      c.lineTo(38, 108);
      c.moveTo(88, 111);
      c.lineTo(90, 108);
      c.stroke();
    } else {
      // mouth — dead level, slightly downturned at the corners
      c.strokeStyle = "#3a2b21";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(46, 117);
      c.lineTo(82, 117);
      c.stroke();
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(46, 117);
      c.lineTo(44, 119);
      c.moveTo(82, 117);
      c.lineTo(84, 119);
      c.stroke();
    }
    // jaw wraps under — shade the oval's bottom edge so the face ends
    // at a chin, not a fade
    const jaw = c.createLinearGradient(0, 128, 0, 158);
    jaw.addColorStop(0, "rgba(46,32,24,0)");
    jaw.addColorStop(1, "rgba(46,32,24,0.4)");
    c.fillStyle = jaw;
    c.fillRect(14, 128, 100, 32);
    // faint nasolabial folds
    c.strokeStyle = "#5f4a3d";
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(42, 100);
    c.quadraticCurveTo(44, 112, 48, 120);
    c.moveTo(86, 100);
    c.quadraticCurveTo(84, 112, 80, 120);
    c.stroke();
  }
  c.restore();
  t.update();
}

/** Temporarily hide the eye geometry above the painted sockets. */
export function hideFigureEyes(scene: Scene, name: string): () => void {
  const eyes = [-1, 1].flatMap((side) =>
    ["eye", "iris"].map((part) => scene.getMeshByName(`${name}.feat.${part}.${side}`)),
  );
  const enabled = eyes.map((eye) => eye?.isEnabled(false));
  eyes.forEach((eye) => eye?.setEnabled(false));
  return () => eyes.forEach((eye, i) => eye?.setEnabled(enabled[i] ?? true));
}

// The face: drawn once per figure as a DynamicTexture on a thin plate
// against the front of the skull. Kept low-contrast — institutional
// neutral, unsettling by restraint rather than by expression.
function faceTexture(name: string, scene: Scene): DynamicTexture {
  const t = new DynamicTexture(name, { width: 256, height: 320 }, scene, true);
  t.hasAlpha = true;
  drawFace(t);
  return t;
}

// soft radial contact shadow — grounds the figure on the terrazzo
// instead of letting feet float on a lit slab
function blobTexture(name: string, scene: Scene): DynamicTexture {
  const t = new DynamicTexture(name, { width: 128, height: 128 }, scene, true);
  t.hasAlpha = true;
  const c = t.getContext();
  const g = c.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.5)");
  g.addColorStop(0.7, "rgba(0,0,0,0.26)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  t.update();
  return t;
}

function box(
  name: string,
  w: number,
  h: number,
  d: number,
  material: Material,
  scene: Scene,
  parent: TransformNode,
  x: number,
  y: number,
  z: number,
): AbstractMesh {
  const m = CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.material = material;
  m.position = new Vector3(x, y, z);
  m.parent = parent;
  return m;
}

function capsule(
  name: string,
  height: number,
  radius: number,
  material: Material,
  scene: Scene,
  parent: TransformNode,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sz = 1,
): Mesh {
  const m = CreateCapsule(name, { height, radius, tessellation: 16, capSubdivisions: 5 }, scene);
  m.material = material;
  m.position.set(x, y, z);
  m.scaling.set(sx, 1, sz);
  m.parent = parent;
  return m;
}

type ProfileRing = [height: number, halfWidth: number, halfDepth: number, depthOffset?: number];

/** Smooth cross-sections give clothes their actual silhouette and carry a continuous UV seam. */
function tailoredMesh(
  name: string,
  scene: Scene,
  parent: TransformNode,
  material: Material,
  profile: ProfileRing[],
): Mesh {
  const sides = 24;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  for (const [i, [y, rx, rz, offset = 0]] of profile.entries()) {
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      positions.push(rx * Math.sin(a), y, offset + rz * Math.cos(a));
      uvs.push(j / sides, i / (profile.length - 1));
      if (i && j < sides) {
        const top = i * (sides + 1) + j;
        const bottom = top - sides - 1;
        indices.push(bottom, top, bottom + 1, bottom + 1, top, top + 1);
      }
    }
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  for (let i = 0; i < profile.length; i++) {
    const a = i * (sides + 1) * 3;
    const b = a + sides * 3;
    const normal = new Vector3(
      normals[a]! + normals[b]!,
      normals[a + 1]! + normals[b + 1]!,
      normals[a + 2]! + normals[b + 2]!,
    ).normalize();
    normals.splice(a, 3, normal.x, normal.y, normal.z);
    normals.splice(b, 3, normal.x, normal.y, normal.z);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.applyToMesh(mesh);
  mesh.parent = parent;
  mesh.material = material;
  return mesh;
}

/**
 * Build a ~1.78 m figure rooted at `parent`, feet at y=0, facing +Z.
 * Height scale applies to the root node.
 */
export function buildFigure(scene: Scene, parent: TransformNode, name: string, opts: FigureOpts): Figure {
  const g = new TransformNode(name, scene);
  g.parent = parent;
  const scale = opts.heightScale ?? 1;
  if (scale !== 1) g.scaling.setAll(scale);

  const sil = opts.kind === "silhouette";
  const one = opts.material;

  // materials — inspector palette unless overridden
  const coat = new StandardMaterial(`${name}.coat`, scene);
  // darker slate — under direct troffers 0.1 still read as pale mannequin
  coat.diffuseColor = sil
    ? new Color3(0.02, 0.02, 0.03)
    : opts.civilian
      ? new Color3(0.25, 0.19, 0.12)
      : new Color3(0.11, 0.16, 0.19);
  coat.specularColor = new Color3(0.015, 0.015, 0.015);
  coat.specularPower = 128;
  if (!sil) {
    const weave = new DynamicTexture(`${name}.coat.weave`, { width: 128, height: 128 }, scene, true);
    const c = weave.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#b8b8b4";
    c.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 4) {
      c.fillStyle = y % 8 === 0 ? "rgba(35,37,38,0.075)" : "rgba(255,255,255,0.045)";
      c.fillRect(0, y, 128, 1);
    }
    for (let x = 0; x < 128; x += 4) {
      c.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.045)" : "rgba(35,37,38,0.055)";
      c.fillRect(x, 0, 1, 128);
    }
    weave.update();
    weave.wrapU = Texture.WRAP_ADDRESSMODE;
    weave.wrapV = Texture.WRAP_ADDRESSMODE;
    weave.uScale = 2.5;
    weave.vScale = 2.5;
    coat.diffuseTexture = weave;
  }
  const skin = new StandardMaterial(`${name}.skin`, scene);
  skin.diffuseColor = sil ? coat.diffuseColor.clone() : new Color3(0.21, 0.16, 0.13);
  skin.specularColor = new Color3(0.008, 0.008, 0.008);
  if (!sil) skin.emissiveColor.set(0.072, 0.049, 0.035);
  // relief skin runs dimmer — small protruding faces catch the troffers
  // directly and blow out at full skin brightness
  const skinRelief = new StandardMaterial(`${name}.skin.relief`, scene);
  skinRelief.diffuseColor = sil ? coat.diffuseColor.clone() : new Color3(0.18, 0.126, 0.095);
  skinRelief.specularColor = new Color3(0.006, 0.006, 0.006);
  if (!sil) skinRelief.emissiveColor.set(0.063, 0.042, 0.032);
  const card = new StandardMaterial(`${name}.card`, scene);
  card.diffuseColor = new Color3(0.8, 0.79, 0.74);
  card.emissiveColor = new Color3(0.18, 0.18, 0.16);
  card.specularColor = new Color3(0.04, 0.04, 0.04);
  const shoeMat = new StandardMaterial(`${name}.shoe`, scene);
  shoeMat.diffuseColor = sil ? coat.diffuseColor.clone() : new Color3(0.05, 0.05, 0.06);
  shoeMat.specularColor = new Color3(0.014, 0.014, 0.014);
  const use = (m: Material) => one ?? m;

  const trousers = new StandardMaterial(`${name}.trousers`, scene);
  trousers.diffuseColor = opts.civilian ? new Color3(0.09, 0.12, 0.18) : new Color3(0.075, 0.094, 0.11);
  trousers.diffuseTexture = coat.diffuseTexture;
  trousers.specularColor = Color3.Black();
  const hips: TransformNode[] = [];
  const knees: TransformNode[] = [];
  for (const sx of [-1, 1]) {
    const hip = new TransformNode(`${name}.hip.${sx}`, scene);
    hip.parent = g;
    hip.position.set(sx * 0.105, 0.86, 0);
    tailoredMesh(`${name}.leg.${sx}`, scene, hip, use(trousers), [
      [-0.43, 0.034, 0.04],
      [-0.39, 0.06, 0.061, 0.015],
      [-0.29, 0.072, 0.068, 0.013],
      [-0.16, 0.084, 0.082],
      [-0.04, 0.09, 0.09],
      [0.06, 0.074, 0.082],
    ]);
    const knee = new TransformNode(`${name}.knee.${sx}`, scene);
    knee.parent = hip;
    knee.position.y = -0.39;
    tailoredMesh(`${name}.calf.${sx}`, scene, knee, use(trousers), [
      [-0.405, 0.048, 0.05],
      [-0.375, 0.052, 0.054, 0.01],
      [-0.34, 0.056, 0.058],
      [-0.23, 0.054, 0.058, -0.011],
      [-0.11, 0.067, 0.065, -0.013],
      [0.04, 0.051, 0.055],
    ]);
    tailoredMesh(`${name}.shoe.${sx}`, scene, knee, use(shoeMat), [
      [-0.47, 0.001, 0.001, 0.045],
      [-0.464, 0.062, 0.127, 0.056],
      [-0.447, 0.063, 0.13, 0.055],
      [-0.425, 0.061, 0.125, 0.053],
      [-0.4, 0.054, 0.103, 0.035],
      [-0.362, 0.046, 0.059, -0.004],
      [-0.35, 0.001, 0.001],
    ]);
    if (!sil) {
      for (const dz of [0.017, 0.037, 0.057]) {
        box(
          `${name}.laces.${sx}.${dz}`,
          0.059,
          0.004,
          0.005,
          use(trousers),
          scene,
          knee,
          0,
          -0.379 - dz * 0.47,
          dz,
        );
      }
    }
    hips.push(hip);
    knees.push(knee);
  }

  tailoredMesh(`${name}.coat.hem`, scene, g, use(coat), [
    [0.819, 0.168, 0.105, -0.014],
    [0.85, 0.185, 0.119],
    [0.96, 0.172, 0.114, -0.013],
    [1.07, 0.157, 0.108, -0.014],
    [1.18, 0.175, 0.122],
    [1.28, 0.205, 0.133],
    [1.38, 0.219, 0.123, -0.007],
    [1.44, 0.22, 0.111, -0.011],
    [1.49, 0.175, 0.092, -0.012],
    [1.53, 0.089, 0.068, -0.008],
    [1.54, 0.049, 0.051],
  ]);

  if (!sil) {
    const band = new StandardMaterial(`${name}.band`, scene);
    band.diffuseColor = new Color3(0.62, 0.46, 0.085);
    band.emissiveColor = new Color3(0.13, 0.092, 0.012);
    tailoredMesh(`${name}.stripe`, scene, g, band, [
      [1.233, 0.194, 0.131],
      [1.247, 0.199, 0.134],
      [1.259, 0.203, 0.135],
    ]);
    box(`${name}.idcard`, 0.056, 0.077, 0.008, card, scene, g, 0.105, 1.354, 0.114);
    const trim = new StandardMaterial(`${name}.lapel`, scene);
    trim.diffuseColor = coat.diffuseColor.scale(0.54);
    trim.specularColor = new Color3(0.015, 0.015, 0.015);
    for (const sx of [-1, 1]) {
      const l = box(`${name}.lapel.${sx}`, 0.039, 0.17, 0.008, trim, scene, g, sx * 0.047, 1.453, 0.1);
      l.rotation.z = -sx * 0.44;
      l.rotation.x = -0.3;
      box(`${name}.pocket.${sx}`, 0.076, 0.021, 0.009, trim, scene, g, sx * 0.102, 1.024, 0.095).rotation.z =
        -sx * 0.22;
    }
    for (const [y, z] of [
      [0.9, 0.117],
      [1.04, 0.103],
      [1.18, 0.124],
      [1.32, 0.133],
    ]) {
      const button = CreateSphere(`${name}.button.${y}`, { diameter: 0.019, segments: 8 }, scene);
      button.parent = g;
      button.material = trim;
      button.scaling.z = 0.26;
      button.position.set(0, y!, z!);
    }
    // neck
    const neck = CreateCylinder(
      `${name}.neck`,
      { height: 0.159, diameterTop: 0.093, diameterBottom: 0.126, tessellation: 18 },
      scene,
    );
    neck.material = use(skin);
    neck.position = new Vector3(0, 1.572, 0);
    neck.parent = g;
  }

  const arms: TransformNode[] = [];
  const elbows: TransformNode[] = [];
  for (const sx of [-1, 1]) {
    const arm = new TransformNode(`${name}.arm.${sx}`, scene);
    arm.parent = g;
    arm.position.set(sx * 0.207, 1.43, -0.005);
    const upperSleeve = tailoredMesh(`${name}.sleeve.up.${sx}`, scene, arm, use(coat), [
      [-0.326, 0.043, 0.047],
      [-0.268, 0.053, 0.057, 0.004],
      [-0.16, 0.066, 0.072],
      [-0.067, 0.076, 0.08],
      [0.008, 0.075, 0.074, 0.003],
      [0.056, 0.048, 0.057],
      [0.075, 0.001, 0.001],
    ]);
    upperSleeve.position.x = sx * 0.029;
    const elbow = new TransformNode(`${name}.elbow.${sx}`, scene);
    elbow.parent = arm;
    elbow.position.set(sx * 0.035, -0.295, 0.004);
    tailoredMesh(`${name}.sleeve.lo.${sx}`, scene, elbow, use(coat), [
      [-0.273, 0.04, 0.042],
      [-0.251, 0.043, 0.047, 0.003],
      [-0.18, 0.048, 0.048],
      [-0.083, 0.056, 0.055],
      [0.027, 0.054, 0.055],
    ]);
    if (!sil) {
      capsule(`${name}.hand.${sx}`, 0.103, 0.037, use(skin), scene, elbow, 0, -0.305, 0.011, 0.73, 0.94);
      for (let i = 0; i < 4; i++) {
        const digit = capsule(
          `${name}.finger.${sx}.${i}`,
          0.064 - i * 0.004,
          0.008,
          use(skin),
          scene,
          elbow,
          0.011 - i * 0.008,
          -0.354 + i * 0.005,
          0.029 - i * 0.005,
          0.9,
          0.95,
        );
        digit.rotation.x = -0.25;
        digit.addLODLevel(6, null);
      }
      capsule(`${name}.thumb.${sx}`, 0.058, 0.013, use(skin), scene, elbow, -sx * 0.025, -0.306, 0.026);
    }
    arms.push(arm);
    elbows.push(elbow);
  }

  // ─── head: sphere skull (elongated for silhouettes), hair, face ──
  const headPivot = new TransformNode(`${name}.headPivot`, scene);
  headPivot.parent = g;
  headPivot.position = new Vector3(0, 1.58, 0);
  const headMesh = CreateSphere(`${name}.head`, { diameter: 0.235, segments: 24 }, scene);
  headMesh.material = use(skin);
  headMesh.scaling = new Vector3(1, sil ? 1.5 : 1.28, 0.96);
  headMesh.position = new Vector3(0, 0.19, 0);
  headMesh.parent = headPivot;
  if (!sil) {
    // hair shell — a second squashed sphere tucked behind the face
    // line; covers crown + back of head under the cap
    const hair = CreateSphere(`${name}.hair`, { diameter: 0.235, segments: 20 }, scene);
    hair.material = use(shoeMat);
    hair.scaling = new Vector3(1.0, 1.22, 0.92);
    hair.position = new Vector3(0, 0.215, -0.028);
    hair.parent = headPivot;
    // peaked service cap — crown, band, and brim over the skull
    const crown = CreateCylinder(
      `${name}.cap.crown`,
      { height: 0.09, diameter: 0.21, tessellation: 14 },
      scene,
    );
    crown.material = use(coat);
    crown.position = new Vector3(0, 0.315, 0);
    crown.parent = headPivot;
    const band = CreateCylinder(
      `${name}.cap.band`,
      { height: 0.028, diameter: 0.205, tessellation: 14 },
      scene,
    );
    band.material = use(shoeMat);
    band.position = new Vector3(0, 0.275, 0);
    band.parent = headPivot;
    box(`${name}.cap.brim`, 0.15, 0.015, 0.13, use(shoeMat), scene, headPivot, 0, 0.272, 0.13);
    // face plate — drawn texture on a thin slab against the skull front
    const faceMat = new StandardMaterial(`${name}.face`, scene);
    faceMat.diffuseTexture = faceTexture(`${name}.face.tex`, scene);
    faceMat.diffuseColor.set(0.24, 0.22, 0.2);
    faceMat.emissiveTexture = faceMat.diffuseTexture;
    faceMat.emissiveColor.set(0.28, 0.237, 0.2);
    // near-zero specular — the plate was catching a white glint blob
    faceMat.specularColor = new Color3(0.004, 0.004, 0.004);
    faceMat.specularPower = 128;
    faceMat.useAlphaFromDiffuseTexture = true;
    const face = CreatePlane(`${name}.faceplate`, { width: 0.183, height: 0.239, updatable: true }, scene);
    const faceData = VertexData.CreatePlane({ width: 0.183, height: 0.239 });
    const facePositions: number[] = [];
    const faceNormals: number[] = [];
    const faceUvs: number[] = [];
    const faceIndices: number[] = [];
    const segments = 18;
    for (let j = 0; j <= segments; j++) {
      for (let i = 0; i <= segments; i++) {
        const u = i / segments;
        const v = j / segments;
        const x = (u - 0.5) * 0.196;
        const y = 0.067 + v * 0.24;
        const nx = x / 0.1175;
        const ny = (y - 0.19) / 0.1504;
        const nz = Math.sqrt(Math.max(0.025, 1 - nx * nx - ny * ny));
        facePositions.push(x, y, 0.113 * nz + 0.0018);
        faceNormals.push(nx, ny, nz);
        faceUvs.push(u, v);
        if (i < segments && j < segments) {
          const a = j * (segments + 1) + i;
          const b = a + segments + 1;
          faceIndices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    faceData.positions = facePositions;
    faceData.normals = faceNormals;
    faceData.uvs = faceUvs;
    faceData.indices = faceIndices;
    faceData.applyToMesh(face);
    face.material = faceMat;
    face.parent = headPivot;
    // dimensional relief — the painted plate reads at a glance, but up
    // close a real nose / cheekbones / jaw edges make him a person
    // instead of a sticker on a sphere. Only front-facing relief: top
    // faces catch the troffers directly and blow out under bloom.
    // Shared `*.feat.*` prefix: walker.faceless hides them all.
    capsule(
      `${name}.feat.nose`,
      0.052,
      0.012,
      use(skinRelief),
      scene,
      headPivot,
      0,
      0.165,
      0.119,
      0.76,
      0.72,
    );
    const noseTip = CreateSphere(`${name}.feat.nosetip`, { diameter: 0.029, segments: 12 }, scene);
    noseTip.material = use(skinRelief);
    noseTip.position.set(0, 0.139, 0.126);
    noseTip.scaling.set(0.9, 0.7, 0.75);
    noseTip.parent = headPivot;
    const eyeWhite = new StandardMaterial(`${name}.eye.white`, scene);
    eyeWhite.diffuseColor = new Color3(0.24, 0.225, 0.2);
    eyeWhite.specularColor = new Color3(0.022, 0.022, 0.022);
    const iris = new StandardMaterial(`${name}.eye.iris`, scene);
    iris.diffuseColor = new Color3(0.16, 0.12, 0.09);
    iris.specularColor = new Color3(0.05, 0.05, 0.05);
    for (const sx of [-1, 1]) {
      const eye = CreateSphere(`${name}.feat.eye.${sx}`, { diameter: 0.034, segments: 16 }, scene);
      eye.material = use(eyeWhite);
      eye.position.set(sx * 0.04, 0.207, 0.109);
      eye.scaling.set(1, 0.42, 0.48);
      eye.parent = headPivot;
      const pupil = CreateSphere(`${name}.feat.iris.${sx}`, { diameter: 0.016, segments: 12 }, scene);
      pupil.material = use(iris);
      pupil.position.set(sx * 0.04, 0.206, 0.124);
      pupil.scaling.set(0.9, 0.9, 0.55);
      pupil.parent = headPivot;
      const brow = capsule(
        `${name}.feat.brow.${sx}`,
        0.046,
        0.007,
        use(skinRelief),
        scene,
        headPivot,
        sx * 0.04,
        0.232,
        0.111,
        1.55,
        0.7,
      );
      brow.rotation.z = sx * 0.06;
    }
    // Rounded cheeks and ears break the mask-like plane of the old face.
    for (const sx of [-1, 1]) {
      const cheek = CreateSphere(`${name}.feat.cheek.${sx}`, { diameter: 0.066, segments: 14 }, scene);
      cheek.material = use(skinRelief);
      cheek.position.set(sx * 0.052, 0.16, 0.095);
      cheek.scaling.set(1, 0.72, 0.48);
      cheek.parent = headPivot;
      cheek.rotation.y = -sx * 0.3;
      const ear = CreateSphere(`${name}.feat.ear.${sx}`, { diameter: 0.062, segments: 14 }, scene);
      ear.material = use(skin);
      ear.position.set(sx * 0.108, 0.187, -0.005);
      ear.scaling.set(0.42, 0.74, 0.52);
      ear.parent = headPivot;
    }
  }
  // contact shadow — rides the root so it follows patrols and freezes
  // with watchers; the stride bob lifts it at most 3 cm, invisible
  const shadowMat = new StandardMaterial(`${name}.blobshadow`, scene);
  shadowMat.diffuseTexture = blobTexture(`${name}.blobshadow.tex`, scene);
  shadowMat.useAlphaFromDiffuseTexture = true;
  shadowMat.disableLighting = true;
  shadowMat.alphaMode = 2;
  shadowMat.backFaceCulling = false;
  const blob = CreatePlane(`${name}.blobshadow`, { width: 0.75, height: 0.55 }, scene);
  blob.material = shadowMat;
  blob.rotation.x = -Math.PI / 2;
  blob.position = new Vector3(0, 0.012, 0);
  blob.parent = g;

  return { root: g, headPivot, hips, knees, arms, elbows, headMesh };
}
