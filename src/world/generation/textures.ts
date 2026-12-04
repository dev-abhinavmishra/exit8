/**
 * Procedural DynamicTextures and authored material atlases for the slice.
 * Procedural variation is seeded so the same run seed reproduces the same
 * harmless surface details.
 */
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";
import type { Scene } from "@babylonjs/core/scene";
import { RngStream } from "../../game/state/rng";
import type { SignSpec } from "../../data/signage";

function tex(name: string, w: number, h: number, scene: Scene): DynamicTexture {
  const t = new DynamicTexture(name, { width: w, height: h }, scene, true);
  t.hasAlpha = false;
  return t;
}

/** Babylon's ICanvasRenderingContext typings are narrower than the real
 *  2D context handed back at runtime. */
type Ctx = CanvasRenderingContext2D;
function ctx(t: DynamicTexture): Ctx {
  const c = t.getContext() as unknown as Ctx;
  // texture contexts persist across repaints — without a reset every
  // painter's scale() compounds and redrawn signs/posters blow up
  c.setTransform(1, 0, 0, 1, 0, 0);
  return c;
}

function finish(t: DynamicTexture): DynamicTexture {
  t.update();
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}

/** A failed atlas must never leave Babylon sampling an uninitialised GPU
 * texture (which appears as a solid black surface). Replace failed assets
 * with a small, legible material-specific atlas and keep a console breadcrumb. */
export function loadTextureWithFallback(
  scene: Scene,
  name: string,
  url: string,
  fallbackColor: string,
  atlasPattern = true,
): Texture {
  const fallback = document.createElement("canvas");
  fallback.width = 256;
  fallback.height = 256;
  const c = fallback.getContext("2d");
  if (c) {
    c.fillStyle = fallbackColor;
    c.fillRect(0, 0, 256, 256);
    if (atlasPattern) {
      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 4; col++) {
          const x = col * 64;
          const y = row * 64;
          const light = (row * 7 + col * 11) % 9;
          c.fillStyle = `rgba(255,255,255,${0.025 + light * 0.003})`;
          c.fillRect(x + 2, y + 2, 60, 60);
          c.fillStyle = "rgba(22,20,18,0.12)";
          c.fillRect(x, y, 64, 2);
          c.fillRect(x, y, 2, 64);
          for (let i = 0; i < 30; i++) {
            const px = x + ((i * 37 + row * 13 + col * 19) % 60) + 2;
            const py = y + ((i * 23 + row * 7 + col * 29) % 60) + 2;
            c.fillStyle = i % 2 ? "rgba(255,255,255,0.035)" : "rgba(18,16,14,0.035)";
            c.fillRect(px, py, 1 + (i % 3), 1);
          }
        }
      }
    }
  }
  const t = new Texture(
    url,
    scene,
    false,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
    undefined,
    (message, exception) => {
      if (!c || scene.isDisposed) return;
      console.warn(`[texture] ${name} failed to load; using a local fallback`, message, exception);
      // Material clones have separate Texture wrappers and retain their own
      // UV transforms. Move all wrappers off the failed GPU texture.
      queueMicrotask(() => {
        if (scene.isDisposed) return;
        const fallbackUrl = fallback.toDataURL("image/png");
        for (const texture of scene.textures.slice()) {
          if (texture instanceof Texture && texture.url === url) {
            texture.updateURL(fallbackUrl);
          }
        }
      });
    },
  );
  t.name = name;
  t.wrapU = Texture.WRAP_ADDRESSMODE;
  t.wrapV = Texture.WRAP_ADDRESSMODE;
  return t;
}

/** Offline Blender render of the concourse architecture for reflections.
 * The six probe faces share one physically lit corridor scene, so steel and
 * glazing sample actual fixtures, mineral panels, and nearby wall surfaces
 * instead of unrelated painted gradients. */
export function buildEnvironmentTexture(scene: Scene): CubeTexture {
  const urls = [
    new URL("../../assets/station-probe-px.webp", import.meta.url).href,
    new URL("../../assets/station-probe-py.webp", import.meta.url).href,
    new URL("../../assets/station-probe-pz.webp", import.meta.url).href,
    new URL("../../assets/station-probe-nx.webp", import.meta.url).href,
    new URL("../../assets/station-probe-ny.webp", import.meta.url).href,
    new URL("../../assets/station-probe-nz.webp", import.meta.url).href,
  ];
  // Keep the mip chain so the PBR roughness level can broaden fixture
  // reflections on satin steel, honed stone, and smoked glass.
  const makeFallbackFaces = () =>
    urls.map((_, i) => {
      const face = document.createElement("canvas");
      face.width = 64;
      face.height = 64;
      const c = face.getContext("2d");
      if (c) {
        const g = c.createLinearGradient(0, 0, 0, 64);
        g.addColorStop(0, "#5b6268");
        g.addColorStop(0.65, i === 1 ? "#8d8b80" : "#454b50");
        g.addColorStop(1, "#252a2e");
        c.fillStyle = g;
        c.fillRect(0, 0, 64, 64);
        c.fillStyle = "rgba(220,214,195,0.2)";
        c.fillRect(8 + (i % 3) * 8, 19, 48, 3);
      }
      return face.toDataURL("image/png");
    });
  let recovering = false;
  const probe = new CubeTexture(urls.join("|"), scene, {
    files: urls,
    noMipmap: false,
    onError: (message, exception) => {
      if (recovering) return;
      recovering = true;
      console.warn(
        "[texture] station reflection probe failed to load; using a local fallback",
        message,
        exception,
      );
      queueMicrotask(() => {
        if (scene.isDisposed || scene.environmentTexture !== probe) return;
        const fallback = new CubeTexture("station-probe-fallback", scene, {
          files: makeFallbackFaces(),
          noMipmap: false,
          onError: () => {
            if (scene.environmentTexture === fallback) scene.environmentTexture = null;
            fallback.dispose();
          },
        });
        scene.environmentTexture = fallback;
        probe.dispose();
      });
    },
  });
  return probe;
}

export interface TextureSet {
  terrazzo: Texture;
  terrazzoMain: Texture;
  wallPanel: Texture;
  wallCourse: Texture; // 4 × 4 atlas of varied individual ceramic wall tiles
  wallCourseBump: DynamicTexture;
  wallCourseResponse: DynamicTexture;
  wallPanelBump: DynamicTexture; // normal map for the grout relief
  wallPanelResponse: DynamicTexture; // packed metallic / roughness response
  terrazzoResponse: DynamicTexture;
  terrazzoResponseMain: DynamicTexture;
  steelResponse: DynamicTexture;
  wallWear: DynamicTexture;
  terrazzoBump: DynamicTexture; // normal map for the brass-joint relief
  terrazzoBumpMain: DynamicTexture;
  shutterBump: DynamicTexture; // normal map for the slat corrugation
  ceilingBump: DynamicTexture; // normal map for the tee-bar recess
  ceilingTile: Texture;
  steel: Texture;
  shutter: DynamicTexture;
  concrete: DynamicTexture;
  concreteBump: DynamicTexture;
  darkGlassNote: DynamicTexture; // subtle smudge map for the gallery glass
  condensation: DynamicTexture; // alpha patch — footsteps.extra visual cue
  posters: DynamicTexture[];
  /** backlit ad lightbox art — one texture per frame */
  ads: DynamicTexture[];
  clockFace: DynamicTexture;
  signs: Map<string, DynamicTexture>;
  terminal: DynamicTexture; // airlock terminal screen (live-updated)
  fadeStrip: DynamicTexture; // linear fade — fake ambient occlusion
  guideStrip: DynamicTexture; // tactile guide bar channels for the floor
  lightShaft: DynamicTexture; // soft volumetric cone under a troffer
  domePad: DynamicTexture; // truncated-dome warning pad at door thresholds
  blinds: DynamicTexture; // horizontal venetian slats, alpha-gapped
  puddle: DynamicTexture; // radial damp patch for floor drains
  contactShadow: DynamicTexture; // soft ground contact beneath static fixtures
  trofferFace: DynamicTexture; // louver-cell diffuser face for lit troffers
  feed: DynamicTexture; // live CCTV feed pane — repainted every ~0.25s
}

/** High-resolution terrazzo material atlas with continuous brass edge inlays. */
function makeTerrazzo(
  scene: Scene,
  name: string,
  atlas: "terrazzo-atlas.webp" | "terrazzo-floor-atlas.webp",
): Texture {
  const url =
    atlas === "terrazzo-floor-atlas.webp"
      ? new URL("../../assets/terrazzo-floor-atlas.webp", import.meta.url).href
      : new URL("../../assets/terrazzo-atlas.webp", import.meta.url).href;
  return loadTextureWithFallback(
    scene,
    name,
    url,
    atlas === "terrazzo-floor-atlas.webp" ? "#80796e" : "#777267",
  );
}

/** Lit troffer diffuser face — parabolic louver cells. Painted bright;
 * the material's emissiveColor still scales it (brown-out, zone knobs). */
function makeTrofferFace(scene: Scene): DynamicTexture {
  const w = 256;
  const h = 128;
  const t = tex("tex.trofferFace", w, h, scene);
  const c = ctx(t);
  c.fillStyle = "#e6d9c0";
  c.fillRect(0, 0, w, h);
  // soft hot centre, warm falloff toward the frame edges — kept under
  // bloom threshold so the louver cells don't smear to a white slab
  const g = c.createRadialGradient(w / 2, h / 2, h * 0.15, w / 2, h / 2, w * 0.62);
  g.addColorStop(0, "rgba(240,232,214,0.4)");
  g.addColorStop(1, "rgba(138,120,94,0.62)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  // louver fins: vertical ribs every ~26px, near-opaque dark so the
  // cells survive the emissive blowout and mip falloff at distance
  for (let x = 0; x <= w; x += 26) {
    c.fillStyle = "rgba(74,62,44,0.92)";
    c.fillRect(x, 0, 4, h);
    c.fillStyle = "rgba(255,255,250,0.5)";
    c.fillRect(x + 4, 0, 2, h);
  }
  // two cross ribs split the cell rows
  for (const y of [h / 3, (2 * h) / 3]) {
    c.fillStyle = "rgba(74,62,44,0.75)";
    c.fillRect(0, y - 2, w, 4);
    c.fillStyle = "rgba(255,255,250,0.35)";
    c.fillRect(0, y + 2, w, 2);
  }
  // faint glass seam line down the diffuser centre
  c.fillStyle = "rgba(120,104,80,0.4)";
  c.fillRect(w / 2 - 1, 0, 2, h);
  return finish(t);
}

/** Height field (0..1, wrapping) -> tangent-space normal map texture.
 * Shared by all procedural bump maps: albedo makers bake groove lines,
 * bump makers rebuild the same grooves in a height field, and this
 * converts them to RGB normals. */
function normalsFromHeight(
  scene: Scene,
  name: string,
  height: Float32Array,
  s: number,
  strength: number,
): DynamicTexture {
  const t = tex(name, s, s, scene);
  const c = ctx(t);
  const img = c.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const xm = (x - 1 + s) % s;
      const xp = (x + 1) % s;
      const ym = (y - 1 + s) % s;
      const yp = (y + 1) % s;
      const dx = (height[y * s + xp]! - height[y * s + xm]!) * strength;
      const dy = (height[yp * s + x]! - height[ym * s + x]!) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * s + x) * 4;
      img.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return finish(t);
}

function normalsFromHeightRect(
  scene: Scene,
  name: string,
  height: Float32Array,
  width: number,
  heightSize: number,
  strength: number,
): DynamicTexture {
  const t = tex(name, width, heightSize, scene);
  const c = ctx(t);
  const img = c.createImageData(width, heightSize);
  for (let y = 0; y < heightSize; y++) {
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const ym = (y - 1 + heightSize) % heightSize;
      const yp = (y + 1) % heightSize;
      const dx = (height[y * width + xp]! - height[y * width + xm]!) * strength;
      const dy = (height[yp * width + x]! - height[ym * width + x]!) * strength;
      const len = Math.hypot(dx, dy, 1);
      const i = (y * width + x) * 4;
      img.data[i] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  return finish(t);
}

function makeShutterBump(scene: Scene): DynamicTexture {
  const s = 512;
  const height = new Float32Array(s * s).fill(1);
  // slat grooves every 32 rows, matching makeShutter's dark 6px seams
  for (let y = 0; y < s; y += 32) {
    for (let gy = y; gy < y + 7; gy++) {
      for (let x = 0; x < s; x++) {
        height[gy * s + x] = 0.4;
      }
    }
  }
  return normalsFromHeight(scene, "tex.shutter.bump", height, s, 5.0);
}

/** Normal map matching the terrazzo atlas's brass-strip edges so the divider
 * channels read as recessed joints under the zone lights — subtler
 * than the wall bump since it's a walked surface. */
function makeTerrazzoBump(scene: Scene, rng: RngStream, moduleGrid = 1): DynamicTexture {
  const s = 1024;
  const height = new Float32Array(s * s).fill(0.5);
  // A honed stone face has fine aggregate relief between the brass joints.
  // Keep it below the joint height step so the tile layout remains legible.
  addValueNoise(height, s, rng, 7, 0.012);
  addValueNoise(height, s, rng, 29, 0.004);
  addValueNoise(height, s, rng, 97, 0.0015);
  const groove = (x0: number, y0: number, w: number, h: number) => {
    for (let y = Math.max(0, y0); y < Math.min(s, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(s, x0 + w); x++) {
        height[y * s + x] = 0.45;
      }
    }
  };
  // The main-hall mesh selects cells of its atlas directly; the smaller
  // vestibule material keeps the original repeat-boundary groove.
  for (let edge = 0; edge <= s; edge += s / moduleGrid) {
    groove(0, edge - 7, s, 14);
    groove(edge - 7, 0, 14, s);
  }
  return normalsFromHeight(scene, "tex.terrazzo.bump", height, s, 3.0);
}

/** High-resolution generated glazed tile atlas for the station wall. */
function makeWallPanel(scene: Scene): Texture {
  const url = new URL("../../assets/wall-panel-atlas-realism.webp", import.meta.url).href;
  return loadTextureWithFallback(scene, "tex.wallPanel", url, "#858b88");
}

function makeWallCourse(scene: Scene): Texture {
  const url = new URL("../../assets/wall-course-atlas-realism.webp", import.meta.url).href;
  return loadTextureWithFallback(scene, "tex.wallCourse", url, "#a39f96");
}

function makeWallCourseResponse(scene: Scene): DynamicTexture {
  const width = 1024;
  const height = 512;
  const t = tex("tex.wallCourse.response", width, height, scene);
  const c = ctx(t);
  const image = c.createImageData(width, height);
  const faceWidth = 256;
  const faceHeight = 128;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x0 = col * faceWidth;
      const y0 = row * faceHeight;
      const scope = `${row}.${col}`;
      const broad = makePeriodicNoise(
        faceWidth,
        faceHeight,
        5,
        3,
        new RngStream("loop.dressing", "wall-course-roughness-broad", scope),
      );
      const glaze = makePeriodicNoise(
        faceWidth,
        faceHeight,
        19,
        9,
        new RngStream("loop.dressing", "wall-course-roughness-glaze", scope),
      );
      const grain = makePeriodicNoise(
        faceWidth,
        faceHeight,
        73,
        37,
        new RngStream("loop.dressing", "wall-course-roughness-grain", scope),
      );
      for (let y = 0; y < faceHeight; y++) {
        for (let x = 0; x < faceWidth; x++) {
          const edge = Math.min(x, faceWidth - 1 - x, y, faceHeight - 1 - y);
          const shoulder = Math.max(0, Math.min(1, edge / 7));
          const eased = shoulder * shoulder * (3 - 2 * shoulder);
          // Smooth glaze has a restrained satin response; mineral haze and
          // cleaning wear raise roughness in soft, irregular islands.
          const surface =
            69 +
            broad[y * faceWidth + x]! * 34 +
            glaze[y * faceWidth + x]! * 25 +
            grain[y * faceWidth + x]! * 11;
          const roughness = Math.round(157 + (surface - 157) * eased);
          const pixel = ((y0 + y) * width + x0 + x) * 4;
          image.data[pixel] = 255;
          image.data[pixel + 1] = roughness;
          image.data[pixel + 2] = 5;
          image.data[pixel + 3] = 255;
        }
      }
    }
  }
  c.putImageData(image, 0, 0);
  t.gammaSpace = false;
  return finish(t);
}

function makeWallCourseBump(scene: Scene): DynamicTexture {
  const width = 1024;
  const heightSize = 512;
  const height = new Float32Array(width * heightSize).fill(0.5);
  const faceWidth = 256;
  const faceHeight = 128;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x0 = col * faceWidth;
      const y0 = row * faceHeight;
      const scope = `${row}.${col}`;
      const clay = makePeriodicNoise(
        faceWidth,
        faceHeight,
        5,
        3,
        new RngStream("loop.dressing", "wall-course-relief-clay", scope),
      );
      const glaze = makePeriodicNoise(
        faceWidth,
        faceHeight,
        19,
        9,
        new RngStream("loop.dressing", "wall-course-relief-glaze", scope),
      );
      const stipple = makePeriodicNoise(
        faceWidth,
        faceHeight,
        73,
        37,
        new RngStream("loop.dressing", "wall-course-relief-stipple", scope),
      );
      for (let y = 0; y < faceHeight; y++) {
        for (let x = 0; x < faceWidth; x++) {
          const edge = Math.min(x, faceWidth - 1 - x, y, faceHeight - 1 - y);
          const shoulder = Math.max(0, Math.min(1, edge / 7));
          const eased = shoulder * shoulder * (3 - 2 * shoulder);
          const roughFace =
            0.5 +
            clay[y * faceWidth + x]! * 0.055 +
            glaze[y * faceWidth + x]! * 0.025 +
            stipple[y * faceWidth + x]! * 0.01;
          height[(y0 + y) * width + x0 + x] = 0.35 + (roughFace - 0.35) * eased;
        }
      }
    }
  }
  return normalsFromHeightRect(scene, "tex.wallCourse.bump", height, width, heightSize, 8);
}

/** Tangent-space normal map matching the generated tile atlas so
 * the grout courses and panel seams catch light as real relief rather
 * than printed lines. Height field → Sobel gradients → RGB normals. */
function makeWallPanelBump(scene: Scene): DynamicTexture {
  const s = 512;
  const height = new Float32Array(s * s).fill(0.5);
  // Glazed ceramic is not perfectly planar. Fine mineral orange-peel and
  // broad kiln waviness break up the otherwise mirror-flat tile faces. Use
  // a private deterministic stream so these material details never reseat
  // the corridor's seeded dressing or anomaly cues.
  const surfaceRng = new RngStream("loop.dressing", "wall-panel-microrelief");
  addValueNoise(height, s, surfaceRng, 8, 0.005);
  addValueNoise(height, s, surfaceRng, 16, 0.012);
  addValueNoise(height, s, surfaceRng, 64, 0.0025);
  const groove = (x0: number, y0: number, w: number, h: number) => {
    for (let y = Math.max(0, y0); y < Math.min(s, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(s, x0 + w); x++) {
        height[y * s + x] = 0.35;
      }
    }
  };
  for (let row = 1; row < 4; row++) groove(0, Math.round((s / 4) * row) - 2, s, 4);
  groove(Math.round(s / 2) - 2, 0, 4, s);
  groove(0, 0, 5, s);
  groove(s - 5, 0, 5, s);
  return normalsFromHeight(scene, "tex.wallPanel.bump", height, s, 5.2);
}

/** Packed PBR response: red = occlusion, green = roughness, blue = metal. */
function makeWallPanelResponse(scene: Scene): DynamicTexture {
  const s = 512;
  const t = tex("tex.wallPanel.response", s, s, scene);
  const c = ctx(t);
  c.fillStyle = "rgb(255,82,5)";
  c.fillRect(0, 0, s, s);
  // Same 2 × 4 atlas as the ceramic albedo. Each old glaze face gets its own
  // satin response while rubbed scratches, chips and mineral haze break the
  // reflections locally; grout stays rough and non-metallic at the recess.
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 2; col++) {
      const x = col * 256;
      const y = row * 128;
      const rough = 60 + ((row * 17 + col * 23) % 27);
      c.fillStyle = `rgb(255,${rough},5)`;
      c.fillRect(x + 5, y + 5, 246, 118);
      for (let i = 0; i < 24; i++) {
        const sx = x + 14 + ((i * 73 + row * 29 + col * 41) % 224);
        const sy = y + 12 + ((i * 47 + row * 31 + col * 17) % 104);
        const worn = 116 + ((i * 19 + row * 13 + col * 7) % 62);
        c.fillStyle = `rgb(255,${worn},5)`;
        c.fillRect(sx, sy, 3 + ((i * 7) % 19), 1 + (i % 3));
      }
    }
  }
  c.fillStyle = "rgb(255,220,5)";
  c.fillRect(0, 0, 4, s);
  c.fillRect(256, 0, 4, s);
  c.fillRect(s - 4, 0, 4, s);
  for (let y = 0; y <= s; y += 128) c.fillRect(0, Math.min(y, s - 2), s, 4);
  t.gammaSpace = false;
  return finish(t);
}

function makeTerrazzoResponse(scene: Scene, variant: "hall" | "trim", moduleGrid = 1): DynamicTexture {
  const s = 512;
  const t = tex("tex.terrazzo.response", s, s, scene);
  const c = ctx(t);
  const responseRng = new RngStream("loop.dressing", `terrazzo-response-${variant}`);
  const roughness = new Float32Array(s * s).fill(0.5);
  // Broad honed patches, light foot scuffs, and fine aggregate all affect
  // the floor's reflected fixture pools. Separate deterministic streams
  // keep hall and vestibule response distinct without changing run dressing.
  addValueNoise(roughness, s, responseRng, 4, 0.2);
  addValueNoise(roughness, s, responseRng, 17, 0.1);
  addValueNoise(roughness, s, responseRng, 73, 0.04);
  const image = c.createImageData(s, s);
  for (let i = 0; i < roughness.length; i++) {
    const value = Math.max(0, Math.min(255, Math.round(82 + roughness[i]! * 20)));
    const p = i * 4;
    image.data[p] = 255;
    image.data[p + 1] = value;
    image.data[p + 2] = 13;
    image.data[p + 3] = 255;
  }
  c.putImageData(image, 0, 0);
  // Narrow, travel-aligned polish streaks break the broad reflected bands
  // into worn stone without making the entire walking surface look wet.
  for (let i = 0; i < 110; i++) {
    const x = responseRng.draw() * s;
    const y = responseRng.draw() * s;
    c.fillStyle = `rgb(255,${58 + responseRng.int(0, 22)},13)`;
    c.beginPath();
    c.ellipse(
      x,
      y,
      0.7 + responseRng.draw() * 1.7,
      5 + responseRng.draw() * 20,
      (responseRng.draw() - 0.5) * 0.12,
      0,
      Math.PI * 2,
    );
    c.fill();
  }
  // Aggregate scatters reflections at a finer scale than the honed cement.
  for (let i = 0; i < 1900; i++) {
    const x = ((i * 73 + i * i * 19) % s) + 0.5;
    const y = ((i * 151 + i * i * 7) % s) + 0.5;
    const r = 72 + ((i * 37) % 42);
    c.fillStyle = `rgb(255,${r},13)`;
    c.beginPath();
    c.ellipse(x, y, 0.6 + (i % 4) * 0.35, 0.6 + (i % 3) * 0.3, (i % 7) * 0.3, 0, Math.PI * 2);
    c.fill();
  }
  // Brass dividers at each material module edge have a smoother response
  // than the worn stone fields inside it.
  c.fillStyle = "rgb(255,58,210)";
  for (let edge = 0; edge <= s; edge += s / moduleGrid) {
    c.fillRect(0, edge - 5, s, 10);
    c.fillRect(edge - 5, 0, 10, s);
  }
  t.gammaSpace = false;
  return finish(t);
}

function makeSteelResponse(scene: Scene): DynamicTexture {
  const s = 512;
  const t = tex("tex.steel.response", s, s, scene);
  const c = ctx(t);
  c.fillStyle = "rgb(255,84,255)";
  c.fillRect(0, 0, s, s);
  // Fine horizontal brushing breaks broad metal highlights into a satin
  // roll-off, with occasional lower-roughness polish marks.
  for (let y = 0; y < s; y++) {
    const rough = 68 + Math.round(9 * Math.sin(y * 0.13) + 5 * Math.sin(y * 0.71));
    c.fillStyle = `rgb(255,${rough},255)`;
    c.fillRect(0, y, s, 1);
  }
  for (let i = 0; i < 72; i++) {
    const y = (i * 193 + i * i * 17) % s;
    const x = (i * 79 + i * i * 13) % s;
    c.fillStyle = `rgb(255,${52 + (i % 19)},255)`;
    c.fillRect(x, y, 12 + (i % 47), 1);
  }
  t.gammaSpace = false;
  return finish(t);
}

/** Alpha decal for mineral deposits below vents and wall joints. */
function makeWallWear(scene: Scene, rng: RngStream): DynamicTexture {
  const w = 256;
  const h = 512;
  const t = tex("tex.wallWear", w, h, scene);
  t.hasAlpha = true;
  const c = ctx(t);
  c.clearRect(0, 0, w, h);

  // Fine airborne dust accumulates near the bottom edge, with no hard
  // rectangular silhouette around the decal.
  const base = c.createLinearGradient(0, h * 0.42, 0, h);
  base.addColorStop(0, "rgba(93,78,59,0)");
  base.addColorStop(0.55, "rgba(93,78,59,0.12)");
  base.addColorStop(1, "rgba(93,78,59,0.46)");
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);

  // Water leaves narrow, discontinuous trails from a few isolated points.
  // Vary the start, length, bend, and opacity so nearby stains do not tile.
  for (let i = 0; i < 26; i++) {
    const x = 8 + rng.draw() * (w - 16);
    const y0 = rng.draw() * 90;
    const length = 100 + rng.draw() * 250;
    const xBend = (rng.draw() - 0.5) * 14;
    const width = 0.8 + rng.draw() * 2.6;
    const alpha = 0.14 + rng.draw() * 0.18;
    const trail = c.createLinearGradient(x, y0, x + xBend, y0 + length);
    trail.addColorStop(0, `rgba(71,66,58,${alpha * 0.18})`);
    trail.addColorStop(0.22, `rgba(71,66,58,${alpha})`);
    trail.addColorStop(0.88, `rgba(71,66,58,${alpha * 0.52})`);
    trail.addColorStop(1, "rgba(71,66,58,0)");
    c.strokeStyle = trail;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x, y0);
    c.bezierCurveTo(x - xBend, y0 + length * 0.34, x + xBend, y0 + length * 0.72, x + xBend, y0 + length);
    c.stroke();
  }

  for (let i = 0; i < 360; i++) {
    const x = rng.draw() * w;
    const y = h * (0.48 + rng.draw() * 0.52);
    const radius = 0.4 + rng.draw() * 1.6;
    const alpha = 0.07 + rng.draw() * 0.14;
    c.fillStyle = `rgba(76,68,56,${alpha})`;
    c.beginPath();
    c.ellipse(x, y, radius, radius * (0.65 + rng.draw() * 0.8), rng.draw() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }

  // Low horizontal abrasion near skirting height from shoes, cleaning
  // equipment, and bags brushing the wall. Keep these weaker than the
  // mineral trails so they read as accumulated contact rather than paint.
  for (let i = 0; i < 34; i++) {
    const x = (i * 71 + i * i * 13) % w;
    const y = h * (0.7 + ((i * 29) % 27) / 100);
    const alpha = 0.08 + (i % 5) * 0.018;
    c.fillStyle = `rgba(74,66,54,${alpha})`;
    c.fillRect(x, y, 6 + ((i * 17) % 30), 1 + (i % 2));
  }

  return finish(t);
}

function makeCeilingTileBump(scene: Scene): DynamicTexture {
  const s = 512;
  const height = new Float32Array(s * s).fill(1);
  const faceSize = 128;
  // Each mineral-fiber panel gets its own porous, compressed surface rather
  // than one repeating normal. Relief tapers into the recessed tee-grid
  // border so no noise bleeds across the physical panel joint.
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const x0 = col * faceSize;
      const y0 = row * faceSize;
      const scope = `${row}.${col}`;
      const fiber = makePeriodicNoise(
        faceSize,
        faceSize,
        5,
        5,
        new RngStream("loop.dressing", "ceiling-fiber-broad", scope),
      );
      const grain = makePeriodicNoise(
        faceSize,
        faceSize,
        21,
        21,
        new RngStream("loop.dressing", "ceiling-fiber-grain", scope),
      );
      const fleck = makePeriodicNoise(
        faceSize,
        faceSize,
        57,
        57,
        new RngStream("loop.dressing", "ceiling-fiber-fleck", scope),
      );
      for (let y = 0; y < faceSize; y++) {
        for (let x = 0; x < faceSize; x++) {
          const edge = Math.min(x, faceSize - 1 - x, y, faceSize - 1 - y);
          const shoulder = Math.max(0, Math.min(1, edge / 6));
          const eased = shoulder * shoulder * (3 - 2 * shoulder);
          const surface =
            0.5 +
            fiber[y * faceSize + x]! * 0.1 +
            grain[y * faceSize + x]! * 0.045 +
            fleck[y * faceSize + x]! * 0.015;
          height[(y0 + y) * s + x0 + x] = 0.4 + (surface - 0.4) * eased;
        }
      }
    }
  }
  return normalsFromHeight(scene, "tex.ceilingTile.bump", height, s, 5);
}

function makeCeilingTile(scene: Scene, rng: RngStream): Texture {
  // Preserve the following dressing textures' seeded sequence after replacing
  // the procedural panel faces with a photographic 4 × 4 mineral-fibre atlas.
  for (let panel = 0; panel < 16; panel++) {
    rng.int(0, 4);
    for (let i = 0; i < 10; i++) {
      for (let draw = 0; draw < 6; draw++) rng.draw();
    }
    for (let i = 0; i < 180; i++) {
      rng.draw();
      rng.draw();
      rng.int(0, 50);
      rng.draw();
      rng.draw();
      rng.draw();
    }
  }
  const url = new URL("../../assets/ceiling-panel-atlas-weathered.webp", import.meta.url).href;
  return loadTextureWithFallback(scene, "tex.ceilingTile", url, "#777976");
}

function makeSteel(scene: Scene, rng: RngStream): Texture {
  // Preserve the old material's stream position so other seeded dressing
  // textures keep their established appearance after swapping the atlas.
  for (let i = 0; i < 872; i++) rng.draw();
  const url = new URL("../../assets/galvanized-steel-atlas.webp", import.meta.url).href;
  return loadTextureWithFallback(scene, "tex.steel", url, "#72787c");
}

/** Security shutter: horizontal slats. */
function makeShutter(scene: Scene, rng: RngStream): DynamicTexture {
  const s = 512;
  const t = tex("tex.shutter", s, s, scene);
  const c = ctx(t);
  c.fillStyle = "#8e9296";
  c.fillRect(0, 0, s, s);
  for (let y = 0; y < s; y += 32) {
    c.fillStyle = "rgba(40,42,46,0.85)";
    c.fillRect(0, y, s, 6);
    const g = 150 + rng.int(0, 24);
    c.fillStyle = `rgb(${g},${g + 3},${g + 6})`;
    c.fillRect(0, y + 6, s, 26);
    c.fillStyle = "rgba(255,255,255,0.12)";
    c.fillRect(0, y + 6, s, 4);
  }
  return finish(t);
}

function makeConcrete(scene: Scene, rng: RngStream): DynamicTexture {
  const s = 512;
  const t = tex("tex.concrete", s, s, scene);
  const c = ctx(t);
  c.fillStyle = "#7c7870";
  c.fillRect(0, 0, s, s);
  for (let i = 0; i < 2400; i++) {
    const g = 105 + rng.int(0, 45);
    c.fillStyle = `rgba(${g},${g - 2},${g - 6},0.4)`;
    c.fillRect(rng.draw() * s, rng.draw() * s, 2 + rng.draw() * 4, 2 + rng.draw() * 4);
  }
  return finish(t);
}

/** Low-amplitude, tileable cast-concrete relief at three scales. */
function addValueNoise(
  height: Float32Array,
  size: number,
  rng: RngStream,
  cells: number,
  amplitude: number,
): void {
  const grid = Array.from({ length: cells * cells }, () => rng.draw() - 0.5);
  const fade = (v: number) => v * v * (3 - 2 * v);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cells;
    const iy = Math.floor(fy);
    const ty = fade(fy - iy);
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cells;
      const ix = Math.floor(fx);
      const tx = fade(fx - ix);
      const a = grid[(iy % cells) * cells + (ix % cells)]!;
      const b = grid[(iy % cells) * cells + ((ix + 1) % cells)]!;
      const c = grid[((iy + 1) % cells) * cells + (ix % cells)]!;
      const d = grid[((iy + 1) % cells) * cells + ((ix + 1) % cells)]!;
      const top = a + (b - a) * tx;
      const bottom = c + (d - c) * tx;
      const index = y * size + x;
      height[index] = height[index]! + (top + (bottom - top) * ty) * amplitude;
    }
  }
}

/** Seeded, periodic value noise for a single rectangular atlas tile. */
function makePeriodicNoise(
  width: number,
  height: number,
  cellsX: number,
  cellsY: number,
  rng: RngStream,
): Float32Array {
  const grid = Array.from({ length: cellsX * cellsY }, () => rng.draw() - 0.5);
  const field = new Float32Array(width * height);
  const fade = (v: number) => v * v * (3 - 2 * v);
  for (let y = 0; y < height; y++) {
    const gy = (y / height) * cellsY;
    const y0 = Math.floor(gy);
    const ty = fade(gy - y0);
    for (let x = 0; x < width; x++) {
      const gx = (x / width) * cellsX;
      const x0 = Math.floor(gx);
      const tx = fade(gx - x0);
      const at = (cx: number, cy: number): number => grid[(cy % cellsY) * cellsX + (cx % cellsX)]!;
      const a = at(x0, y0);
      const b = at(x0 + 1, y0);
      const c = at(x0, y0 + 1);
      const d = at(x0 + 1, y0 + 1);
      const top = a + (b - a) * tx;
      const bottom = c + (d - c) * tx;
      field[y * width + x] = top + (bottom - top) * ty;
    }
  }
  return field;
}

function makeConcreteBump(scene: Scene, rng: RngStream): DynamicTexture {
  const s = 512;
  const height = new Float32Array(s * s).fill(0.5);
  addValueNoise(height, s, rng, 5, 0.08);
  addValueNoise(height, s, rng, 17, 0.035);
  addValueNoise(height, s, rng, 53, 0.012);
  return normalsFromHeight(scene, "tex.concrete.bump", height, s, 1.15);
}

function makeSmudge(scene: Scene, rng: RngStream): DynamicTexture {
  const s = 512;
  const t = tex("tex.smudge", s, s, scene);
  t.hasAlpha = true;
  const c = ctx(t);
  c.clearRect(0, 0, s, s);
  for (let i = 0; i < 92; i++) {
    const x = rng.draw() * s;
    const y = rng.draw() * s;
    const rx = 8 + rng.draw() * 42;
    const ry = 1.5 + rng.draw() * 5.5;
    const angle = rng.range(-0.65, 0.65);
    const grad = c.createRadialGradient(x, y, 0, x, y, rx);
    grad.addColorStop(0, "rgba(214,218,215,0.095)");
    grad.addColorStop(0.48, "rgba(194,201,198,0.055)");
    grad.addColorStop(1, "rgba(180,188,185,0)");
    c.fillStyle = grad;
    c.beginPath();
    c.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2);
    c.fill();
  }
  return finish(t);
}

/** Condensation bloom with beads and short runs — the breath-on-glass cue. */
function makeCondensation(scene: Scene): DynamicTexture {
  const s = 256;
  const t = tex("tex.condensation", s, s, scene);
  t.hasAlpha = true;
  const c = ctx(t);
  c.clearRect(0, 0, s, s);
  const grad = c.createRadialGradient(128, 124, 12, 128, 124, 122);
  grad.addColorStop(0, "rgba(215,224,228,0.42)");
  grad.addColorStop(0.58, "rgba(205,216,222,0.24)");
  grad.addColorStop(1, "rgba(200,210,215,0)");
  c.fillStyle = grad;
  c.fillRect(0, 0, s, s);

  // A fixed local stream keeps the authored glass pattern stable across
  // seeds and makes the screenshot cue reproducible. Rejection sampling
  // concentrates beads in a loose handprint-sized patch without a hard edge.
  let state = 0x6d2b79f5;
  const random = (): number => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
  let beads = 0;
  let attempts = 0;
  while (beads < 190 && attempts++ < 1200) {
    const x = 128 + (random() + random() - 1) * 102;
    const y = 124 + (random() + random() - 1) * 104;
    const dx = (x - 128) / 112;
    const dy = (y - 124) / 116;
    const radial = dx * dx + dy * dy;
    if (radial > 0.9 || random() > 0.82 - radial * 0.18) continue;

    const radius = 0.55 + random() * 1.35;
    const alpha = 0.12 + random() * 0.18;
    const bead = c.createRadialGradient(x - radius * 0.3, y - radius * 0.35, radius * 0.12, x, y, radius);
    bead.addColorStop(0, `rgba(246,249,250,${alpha.toFixed(3)})`);
    bead.addColorStop(0.55, `rgba(218,229,233,${(alpha * 0.72).toFixed(3)})`);
    bead.addColorStop(1, "rgba(190,205,211,0)");
    c.fillStyle = bead;
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fill();
    beads++;
  }

  // Only the larger coalesced beads leave short trails. The slight lean and
  // varied lengths keep the runs from forming a repeated brush pattern.
  for (let i = 0; i < 11; i++) {
    const x = 52 + random() * 152;
    const y = 48 + random() * 144;
    const length = 3 + random() * 9;
    c.strokeStyle = `rgba(226,235,238,${(0.13 + random() * 0.12).toFixed(3)})`;
    c.lineWidth = 0.55 + random() * 0.5;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(x + 0.25, y + length * 0.55, x + 0.7, y + length);
    c.stroke();
  }
  return finish(t);
}

export interface PosterDef {
  title: string;
  sub: string[];
  bg: string;
  fg: string;
  /** draws an engraved staff portrait instead of a text block */
  portrait?: boolean;
}

/** Fictional notice posters — municipal micro-copy, never real branding. */
export const POSTER_DEFS: PosterDef[] = [
  {
    title: "QUIET HOURS",
    sub: ["CONCOURSE OBSERVES", "22:00 – 06:00", "CIVIC WORKS AUTHORITY"],
    bg: "#20242a",
    fg: "#e8a33d",
  },
  {
    title: "FACE OF THE ROUTE",
    sub: ["INSPECTOR R. VANCE", "27 YEARS ON LOOP 7"],
    bg: "#232120",
    fg: "#d8d5cd",
    portrait: true,
  },
  {
    title: "REPORT DRIFT",
    sub: ["UNLOGGED CHANGES ARE", "A ROUTE SAFETY ISSUE", "DIAL 7-700 INTERNAL"],
    bg: "#2a2024",
    fg: "#d8d5cd",
  },
  {
    title: "KEEP LEFT",
    sub: ["LOOP 7 TRAVELS NORTH", "SOUTH PASSAGE IS", "INSPECTION ONLY"],
    bg: "#252322",
    fg: "#e8a33d",
  },
  {
    title: "SHIFT CHANGES",
    sub: ["OVERTIME IS APPROVED", "BY YOUR LAST SHIFT'S", "FILING. SIGN FIRST."],
    bg: "#22262c",
    fg: "#9fb8c8",
  },
];

/** Redraw a poster texture in place — used at build and by poster anomalies. */
export function drawPoster(
  t: DynamicTexture,
  d: PosterDef,
  mirror = false,
  hollow = false,
  grin = false,
  gaze = 0,
): void {
  const w = 256;
  const h = 384;
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / w, sz.height / h);
  c.fillStyle = d.bg;
  c.fillRect(0, 0, w, h);
  if (mirror) {
    c.save();
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.strokeStyle = d.fg;
  c.lineWidth = 6;
  c.strokeRect(10, 10, w - 20, h - 20);
  c.fillStyle = d.fg;
  c.font = "bold 24px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText(d.title, w / 2, 76);
  if (d.portrait) {
    // engraved staff portrait — dark shoulder block, pale face oval,
    // crude woodcut features; hollow swaps the eyes for void sockets
    c.fillStyle = "#17191d";
    c.beginPath();
    c.ellipse(w / 2, 215, 50, 60, 0, 0, Math.PI * 2);
    c.fill();
    c.fillRect(w / 2 - 70, 262, 140, 64);
    c.fillStyle = hollow ? "#4a443e" : "#c9c2b4";
    c.beginPath();
    c.ellipse(w / 2, 208, 37, 47, 0, 0, Math.PI * 2);
    c.fill();
    const eyeY = grin ? 3.4 : 5;
    if (gaze !== 0 && !hollow) {
      // readable eyes with a pupil that slides to track the viewer —
      // whites bright enough to lift off the pale face oval
      c.fillStyle = "#efe9d8";
      c.strokeStyle = "#3a352c";
      c.lineWidth = 1.4;
      for (const sx of [-13, 13]) {
        c.beginPath();
        c.ellipse(w / 2 + sx, 199, 9, 6, 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
      }
      c.fillStyle = "#100e0a";
      for (const sx of [-13, 13]) {
        c.beginPath();
        c.ellipse(w / 2 + sx + gaze * 4, 199.5, 3.8, 5, 0, 0, Math.PI * 2);
        c.fill();
      }
      // pinprick catchlights so the pupils read as wet eyes up close
      c.fillStyle = "#efe9d8";
      for (const sx of [-13, 13]) {
        c.beginPath();
        c.arc(w / 2 + sx + gaze * 4 - 1, 197.5, 0.8, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      c.fillStyle = hollow ? "#08080a" : "#2a2622";
      c.beginPath();
      c.ellipse(w / 2 - 13, 199, hollow ? 8 : 5, hollow ? 11 : eyeY, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(w / 2 + 13, 199, hollow ? 8 : 5, hollow ? 11 : eyeY, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.strokeStyle = hollow ? "#1c1a18" : "#4a443c";
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(w / 2, 206);
    c.lineTo(w / 2 - 3, 224);
    c.stroke();
    if (grin) {
      // the smile is drawn too wide — an open dark crescent under the
      // cheekbones, corners pulled past where a mouth should reach
      c.fillStyle = "#141210";
      c.beginPath();
      c.ellipse(w / 2, 232, 19, 13, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#c9c2b4";
      c.fillRect(w / 2 - 16, 224, 32, 7); // teeth strip catching the light
      c.strokeStyle = "#4a443c";
      c.lineWidth = 2.5;
      c.beginPath();
      c.ellipse(w / 2, 232, 19, 13, 0, 0, Math.PI * 2);
      c.stroke();
    } else {
      c.beginPath();
      c.moveTo(w / 2 - 11, 238);
      c.lineTo(w / 2 + 11, 238);
      c.stroke();
    }
    c.font = "15px Arial, sans-serif";
    c.fillStyle = d.fg;
    d.sub.forEach((line, j) => c.fillText(line, w / 2, 300 + j * 24));
  } else {
    c.font = "16px Arial, sans-serif";
    d.sub.forEach((line, j) => c.fillText(line, w / 2, 150 + j * 44));
  }
  c.font = "15px Arial, sans-serif";
  c.fillText("— 7 —", w / 2, h - 40);
  if (mirror) c.restore();
  t.update();
}

function makePosters(scene: Scene): DynamicTexture[] {
  return POSTER_DEFS.map((d, i) => {
    const t = tex(`tex.poster.${i}`, 512, 768, scene);
    drawPoster(t, d);
    return finish(t);
  });
}

/** Backlit ad lightboxes — fictional concourse advertising, brighter
 * register than the print posters (these glow; those don't). */
export const AD_DEFS: PosterDef[] = [
  {
    title: "HARBOUR LINE COFFEE",
    sub: ["ROASTED AT PIER 9", "SERVED 05:30 – 23:00", "STALL B — SOUTH END"],
    bg: "#1d2b33",
    fg: "#e8c06a",
  },
  {
    title: "THE DEEP PLATFORMS",
    sub: ["A PHOTOGRAPHIC SURVEY", "OF THE LOWER ROUTES", "CIVIC ARCHIVE — FREE"],
    bg: "#23201c",
    fg: "#b8cdd8",
  },
  {
    title: "LOST: ONE MITTEN",
    sub: ["GREY WOOL, LEFT HAND", "LOST NEAR THE CLOCK", "REWARD: A THANK YOU"],
    bg: "#2b2620",
    fg: "#d8d0c0",
  },
];

/** Redraw an ad face in place — build and ads.* anomalies. `face`
 * replaces the art with a lit portrait; `gaze` slides its eyes −1..1. */
export function drawAd(t: DynamicTexture, d: PosterDef, face = false, gaze = 0): void {
  const w = 256;
  const h = 384;
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / w, sz.height / h);
  c.fillStyle = d.bg;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = d.fg;
  c.lineWidth = 5;
  c.strokeRect(8, 8, w - 16, h - 16);
  if (face) {
    // lit portrait that is not in the ad: head too large, lit too evenly
    const cx = w / 2,
      cy = h * 0.44;
    c.fillStyle = "#cfc4b4";
    c.beginPath();
    c.ellipse(cx, cy, 62, 84, 0, 0, Math.PI * 2);
    c.fill();
    // hair cap
    c.fillStyle = "#241f1c";
    c.beginPath();
    c.ellipse(cx, cy - 58, 58, 34, 0, Math.PI, Math.PI * 2);
    c.fill();
    // eyes — gaze slides the pupils ±10px
    const off = gaze * 10;
    for (const ex of [-26, 26]) {
      c.fillStyle = "#1a1715";
      c.beginPath();
      c.ellipse(cx + ex + off, cy - 8, 7, 5, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = "#8a7a68";
    c.fillRect(cx - 4, cy + 8, 8, 22); // nose
    c.fillStyle = "#6b5a4c";
    c.fillRect(cx - 18, cy + 48, 36, 5); // mouth, flat
    c.fillStyle = d.fg;
    c.font = "bold 18px Arial, sans-serif";
    c.textAlign = "center";
    c.fillText(d.title, w / 2, h - 40);
  } else {
    c.fillStyle = d.fg;
    c.font = "bold 22px Arial, sans-serif";
    c.textAlign = "center";
    c.fillText(d.title, w / 2, 84);
    c.font = "15px Arial, sans-serif";
    d.sub.forEach((l, i) => c.fillText(l, w / 2, 170 + i * 42));
    // bottom brand bar — the lightbox ad read
    c.fillRect(30, h - 68, w - 60, 3);
    c.font = "12px Arial, sans-serif";
    c.fillText("ADVERTISING — CIVIC TRANSIT", w / 2, h - 44);
  }
  t.update();
}

/** What the east-wall camera sees: an elevated side view of its own
 * stretch — floor fills the frame, the west wall is a band along the
 * top, the corridor's long axis reads left-to-right. Repainted live:
 * the walker and the player are both dots on it. */
export interface FeedView {
  /** player x/z, corridor coords */
  px: number;
  pz: number;
  /** walker z (his x hovers mid-lane) */
  wz: number;
  /** a third static presence at this z — feed.figure */
  ghostZ?: number;
  /** draw nobody at all — feed.empty */
  empty?: boolean;
  /** 0..1 static roll — feed.static */
  statik?: number;
}

export function drawFeed(t: DynamicTexture, v: FeedView): void {
  const w = 256;
  const h = 192;
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / w, sz.height / h);
  // Z ranges the lens can see: 22m centered on its mount at z22.
  const zMin = 14;
  const zMax = 34;
  const sx = (z: number) => ((z - zMin) / (zMax - zMin)) * w;
  // X (east near → west far) maps to depth: floor band runs y122..186.
  const sy = (x: number) => 186 - ((x + 1.8) / 3.6) * 64;

  // ── the room ──
  c.fillStyle = "#0b0d0e";
  c.fillRect(0, 0, w, h);
  // west wall band — dim lit face above the baseboard seam
  const wallG = c.createLinearGradient(0, 34, 0, 122);
  wallG.addColorStop(0, "#232a2c");
  wallG.addColorStop(1, "#313a3c");
  c.fillStyle = wallG;
  c.fillRect(0, 34, w, 88);
  // fixture marks on the wall: the z16.5 lightbox glows faint, a dark
  // recess at z18 washroom mouth edge, panels as charcoal rects
  c.fillStyle = "#454f4e";
  c.fillRect(sx(16.1), 58, sx(17) - sx(16.1), 34); // lightbox glow
  c.fillStyle = "#141819";
  c.fillRect(sx(24.4), 46, sx(25.6) - sx(24.4), 76); // dark recess/edge
  c.fillStyle = "#1a1f20";
  c.fillRect(sx(28.4), 60, sx(29.4) - sx(28.4), 62); // another panel seam
  // baseboard seam
  c.fillStyle = "#101415";
  c.fillRect(0, 120, w, 3);
  // floor field
  const floorG = c.createLinearGradient(0, 122, 0, h);
  floorG.addColorStop(0, "#262b2c");
  floorG.addColorStop(1, "#171b1c");
  c.fillStyle = floorG;
  c.fillRect(0, 123, w, h - 123);
  // tactile guide strip — a pale dashed line across the floor at its lane
  c.fillStyle = "rgba(150,140,90,0.5)";
  for (let z = zMin; z < zMax; z += 0.8) {
    c.fillRect(sx(z), sy(-0.6), 3, 2);
  }
  // troffer pools — soft ellipses where the lane light lands
  for (const tz of [19, 27]) {
    const g = c.createRadialGradient(sx(tz), sy(0), 2, sx(tz), sy(0), 26);
    g.addColorStop(0, "rgba(190,200,195,0.28)");
    g.addColorStop(1, "rgba(190,200,195,0)");
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(sx(tz), sy(0), 26, 12, 0, 0, Math.PI * 2);
    c.fill();
  }
  // ── the dots ──
  const dot = (x: number, z: number, r: number, col: string, ring = false) => {
    const dx = sx(z);
    const dy = sy(x);
    if (dx < 4 || dx > w - 4) return; // out of frame
    // contact smudge first, then the body
    c.fillStyle = "rgba(0,0,0,0.55)";
    c.beginPath();
    c.ellipse(dx, dy + r * 0.9, r * 1.6, r * 0.5, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = col;
    c.beginPath();
    c.ellipse(dx, dy, r, r * 1.7, 0, 0, Math.PI * 2);
    c.fill();
    if (ring) {
      c.strokeStyle = "rgba(230,235,230,0.5)";
      c.lineWidth = 1;
      c.beginPath();
      c.ellipse(dx, dy, r + 3.5, r * 1.7 + 3.5, 0, 0, Math.PI * 2);
      c.stroke();
    }
  };
  if (!v.empty) {
    dot(v.px, v.pz, 4.5, "#c7cdc9", true); // the player — ringed
    dot(0.55, v.wz, 4, "#9aa49f"); // the inspector, mid-lane
    if (v.ghostZ !== undefined) dot(0.1, v.ghostZ, 4.2, "#6f7a75");
  }
  // ── the glass ──
  if (v.statik && v.statik > 0) {
    const bandY = (v.statik * 7919) % h; // deterministic roll position
    for (let y = 0; y < h; y += 3) {
      const near = Math.abs(y - bandY) < 14 ? 0.3 : 0.05;
      c.fillStyle = `rgba(210,220,215,${near * v.statik})`;
      c.fillRect(0, y, w, 1);
    }
    c.fillStyle = `rgba(8,10,10,${0.4 * v.statik})`;
    c.fillRect(0, 0, w, h);
  } else {
    // faint scanlines always
    c.fillStyle = "rgba(0,0,0,0.06)";
    for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
  }
  // ── the overlay ──
  c.fillStyle = "rgba(190,200,195,0.8)";
  c.font = "bold 11px monospace";
  c.textAlign = "left";
  c.fillText("CAM 01", 8, 16);
  c.fillText("CORRIDOR E", 8, 28);
  c.fillStyle = "#d84040";
  c.beginPath();
  c.arc(w - 34, 12, 3.5, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "rgba(190,200,195,0.8)";
  c.textAlign = "right";
  c.fillText("REC", w - 8, 16);
  c.textAlign = "center";
  c.fillText("LOOP 7", w / 2, h - 8);
  t.update();
}

function makeFeed(scene: Scene): DynamicTexture {
  const t = tex("tex.feed", 512, 384, scene);
  drawFeed(t, { px: 0.9, pz: 1.5, wz: 22 });
  return finish(t);
}

function makeAds(scene: Scene): DynamicTexture[] {
  return AD_DEFS.map((d, i) => {
    const t = tex(`tex.ads.${i}`, 512, 768, scene);
    drawAd(t, d);
    return finish(t);
  });
}

/** Field-note paper — cream memo stock, typed header, small body lines. */
export function drawNote(t: DynamicTexture, d: { title: string; lines: string[] }): void {
  const w = 256;
  const h = 352;
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / w, sz.height / h);
  c.fillStyle = "#d9d3c2";
  c.fillRect(0, 0, w, h);
  // typed-paper grain: a few faint horizontal rules
  c.strokeStyle = "rgba(70,60,50,0.18)";
  c.lineWidth = 1;
  for (let y = 64; y < h - 40; y += 22) {
    c.beginPath();
    c.moveTo(18, y);
    c.lineTo(w - 18, y);
    c.stroke();
  }
  c.fillStyle = "#262019";
  c.textAlign = "left";
  c.font = "bold 15px 'Courier New', monospace";
  c.fillText(d.title, 18, 40);
  c.strokeStyle = "#262019";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(18, 50);
  c.lineTo(w - 18, 50);
  c.stroke();
  c.font = "14px 'Courier New', monospace";
  d.lines.forEach((line, j) => c.fillText(line, 18, 84 + j * 22));
  c.textAlign = "right";
  c.fillStyle = "rgba(90,70,50,0.7)";
  c.font = "11px 'Courier New', monospace";
  c.fillText("CWA/OPS", w - 14, h - 14);
  t.update();
}

/**
 * Draw a clock face in place — used at build and by clock anomalies.
 * `numerals[i]` is the numeral drawn at clock position i+1; omit for 1–12.
 */
export function drawClockFace(t: DynamicTexture, numerals?: number[]): void {
  const s = 256;
  const c = ctx(t);
  const ts = t.getSize().width;
  c.scale(ts / s, ts / s);
  c.clearRect(0, 0, s, s);
  c.fillStyle = "#eceae3";
  c.beginPath();
  c.arc(s / 2, s / 2, s / 2 - 4, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "#2a2c30";
  c.lineWidth = 6;
  c.stroke();
  c.fillStyle = "#2a2c30";
  c.textAlign = "center";
  c.textBaseline = "middle";
  for (let i = 1; i <= 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const r = s / 2 - 34;
    c.font = "bold 22px Arial, sans-serif";
    const n = numerals?.[i - 1] ?? i;
    c.fillText(String(n), s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
  }
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const r0 = s / 2 - (i % 5 === 0 ? 18 : 12);
    const r1 = s / 2 - 8;
    c.strokeStyle = "#2a2c30";
    c.lineWidth = i % 5 === 0 ? 3 : 1.5;
    c.beginPath();
    c.moveTo(s / 2 + Math.cos(a) * r0, s / 2 + Math.sin(a) * r0);
    c.lineTo(s / 2 + Math.cos(a) * r1, s / 2 + Math.sin(a) * r1);
    c.stroke();
  }
  c.fillStyle = "#4a4d52";
  c.font = "11px Arial, sans-serif";
  c.fillText("CWA STANDARD", s / 2, s / 2 + 52);
  t.update();
}

function makeClockFace(scene: Scene): DynamicTexture {
  const t = tex("tex.clockFace", 384, 384, scene);
  t.hasAlpha = true;
  drawClockFace(t);
  return finish(t);
}

/** Original walking-person glyph — head disc, torso stroke, splayed
 * stride legs, one arm stroke. `dir` ±1 mirrors it. ~52 px tall. */
export function drawFigure(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: number,
  color: string,
): void {
  c.save();
  c.translate(cx, cy);
  c.scale(dir, 1);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineCap = "round";
  // head
  c.beginPath();
  c.arc(4, -24, 7, 0, Math.PI * 2);
  c.fill();
  // torso + arm (one continuous stroke leaning into the walk)
  c.lineWidth = 6;
  c.beginPath();
  c.moveTo(0, -14);
  c.lineTo(-2, 6);
  c.lineTo(10, 16);
  c.stroke();
  // stride legs — lead leg forward, trail leg back
  c.beginPath();
  c.moveTo(-2, 6);
  c.lineTo(12, 26);
  c.lineTo(16, 30);
  c.moveTo(-2, 6);
  c.lineTo(-12, 24);
  c.lineTo(-8, 30);
  c.stroke();
  c.restore();
}

export function drawSign(t: DynamicTexture, spec: SignSpec, mirror = false): void {
  const w = 512;
  const h = 160;
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / w, sz.height / h);
  const tones = {
    amber: { bg: "#23262c", fg: "#e8a33d", edge: "#e8a33d" },
    cyan: { bg: "#1e2a2c", fg: "#7fd4e0", edge: "#4fa8b8" },
    dark: { bg: "#17191d", fg: "#c9c6bc", edge: "#4a4d52" },
    green: { bg: "#0d2416", fg: "#5fe08a", edge: "#3da867" },
  }[spec.tone];
  if (mirror) {
    c.save();
    c.translate(w, 0);
    c.scale(-1, 1);
  }
  c.fillStyle = tones.bg;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = tones.edge;
  c.lineWidth = 4;
  c.strokeRect(8, 8, w - 16, h - 16);
  c.fillStyle = tones.fg;
  c.textAlign = "center";
  c.font = "bold 44px Arial, sans-serif";
  const arrow = spec.arrow === "right" ? "  →" : spec.arrow === "left" ? "←  " : "";
  // fit-to-width: long titles shrink before they can reach the pictogram
  const title = spec.title + arrow;
  const maxW = spec.figure ? w - 150 : w - 70;
  const tw = c.measureText(title).width;
  if (tw > maxW) c.font = `bold ${Math.floor((44 * maxW) / tw)}px Arial, sans-serif`;
  c.fillText(title, spec.figure ? w / 2 + 26 : w / 2, spec.sub ? 78 : 92);
  if (spec.figure) drawFigure(c, 32, 74, spec.figure === "right" ? 1 : -1, tones.fg);
  if (spec.sub) {
    c.font = "24px Arial, sans-serif";
    c.fillStyle = spec.tone === "dark" ? tones.fg : "#c9c6bc";
    c.fillText(spec.sub, w / 2, 122);
  }
  if (mirror) c.restore();
  t.update();
}

function makeSignTexture(spec: SignSpec, scene: Scene): DynamicTexture {
  const t = tex(`tex.${spec.id}`, 768, 240, scene);
  drawSign(t, spec);
  return finish(t);
}

/** Live airlock terminal — rewritten per loop transition. */
function makeTerminal(scene: Scene): DynamicTexture {
  const t = tex("tex.terminal", 768, 384, scene);
  const c = ctx(t);
  c.fillStyle = "#10141a";
  c.fillRect(0, 0, 768, 384);
  return finish(t);
}

export function buildTextureSet(scene: Scene, rng: RngStream, signs: SignSpec[]): TextureSet {
  const signMap = new Map<string, DynamicTexture>();
  for (const s of signs) signMap.set(s.id, makeSignTexture(s, scene));
  return {
    terrazzo: makeTerrazzo(scene, "tex.terrazzo", "terrazzo-atlas.webp"),
    terrazzoMain: makeTerrazzo(scene, "tex.terrazzo.main", "terrazzo-floor-atlas.webp"),
    wallPanel: makeWallPanel(scene),
    wallCourse: makeWallCourse(scene),
    wallCourseBump: makeWallCourseBump(scene),
    wallCourseResponse: makeWallCourseResponse(scene),
    wallPanelBump: makeWallPanelBump(scene),
    wallPanelResponse: makeWallPanelResponse(scene),
    terrazzoResponse: makeTerrazzoResponse(scene, "trim"),
    terrazzoResponseMain: makeTerrazzoResponse(scene, "hall", 4),
    steelResponse: makeSteelResponse(scene),
    wallWear: makeWallWear(scene, rng),
    terrazzoBump: makeTerrazzoBump(scene, rng),
    terrazzoBumpMain: makeTerrazzoBump(scene, rng, 4),
    shutterBump: makeShutterBump(scene),
    ceilingBump: makeCeilingTileBump(scene),
    ceilingTile: makeCeilingTile(scene, rng),
    steel: makeSteel(scene, rng),
    shutter: makeShutter(scene, rng),
    concrete: makeConcrete(scene, rng),
    concreteBump: makeConcreteBump(scene, rng),
    darkGlassNote: makeSmudge(scene, rng),
    condensation: makeCondensation(scene),
    posters: makePosters(scene),
    ads: makeAds(scene),
    feed: makeFeed(scene),
    clockFace: makeClockFace(scene),
    signs: signMap,
    terminal: makeTerminal(scene),
    fadeStrip: drawFadeStrip(tex("tex.fadeStrip", 256, 64, scene), "up"),
    guideStrip: makeGuideStrip(scene),
    lightShaft: makeLightShaft(scene),
    domePad: makeDomePad(scene),
    blinds: makeBlinds(scene),
    puddle: makePuddle(scene),
    contactShadow: makeContactShadow(scene),
    trofferFace: makeTrofferFace(scene),
  };
}

/** Matte, lightly tracked high-visibility surface for the modular tactile
 * tiles. The four raised directional ribs are physical geometry in fixtures. */
function makeGuideStrip(scene: Scene): DynamicTexture {
  const t = tex("tex.guideStrip", 256, 256, scene);
  const c = ctx(t);
  const wear = new RngStream("loop.dressing", "tactile-tile-wear");
  c.scale(2, 2);
  const base = c.createLinearGradient(0, 0, 128, 128);
  base.addColorStop(0, "#d5c16a");
  base.addColorStop(0.5, "#ceb95e");
  base.addColorStop(1, "#c9b35b");
  c.fillStyle = base;
  c.fillRect(0, 0, 128, 128);
  // Fine pigment and shoe transfer break the factory-perfect color without
  // reducing the yellow contrast needed to spot missing or altered sections.
  for (let i = 0; i < 2200; i++) {
    const x = wear.range(0, 128);
    const y = wear.range(0, 128);
    const dark = wear.range(36, 70);
    c.fillStyle = `rgba(${dark + 8},${dark + 5},${dark},${wear.range(0.018, 0.075)})`;
    const size = wear.range(0.2, 0.8);
    c.fillRect(x, y, size, size);
  }
  for (let i = 0; i < 20; i++) {
    const x = wear.range(4, 124);
    const y = wear.range(4, 124);
    c.strokeStyle = `rgba(61,55,38,${wear.range(0.025, 0.07)})`;
    c.lineWidth = wear.range(0.25, 0.8);
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + wear.range(-2, 2), y + wear.range(2, 15));
    c.stroke();
  }
  t.update();
  return finish(t);
}

/** Tactile warning pad: the truncated-dome field laid before each
 * airlock door line — amber mat with a raised dot grid, lit edge. */
function makeDomePad(scene: Scene): DynamicTexture {
  const t = tex("tex.domePad", 256, 64, scene);
  const c = ctx(t);
  c.scale(2, 2);
  c.fillStyle = "#5d5130";
  c.fillRect(0, 0, 128, 32);
  for (let ry = 0; ry < 3; ry++) {
    for (let rx = 0; rx < 12; rx++) {
      const x = 8 + rx * 10 + (ry % 2) * 5;
      const y = 8 + ry * 9;
      // dot = pale crown + dark under-edge
      c.fillStyle = "#4a4024";
      c.beginPath();
      c.arc(x, y + 0.8, 3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#a8934f";
      c.beginPath();
      c.arc(x, y, 3, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#c2ad67";
      c.beginPath();
      c.arc(x - 0.7, y - 0.8, 1.1, 0, Math.PI * 2);
      c.fill();
    }
  }
  t.update();
  return finish(t);
}

/** Venetian blinds drawn behind one gallery bay: thin horizontal slats
 * with gaps that let the room's cove line bleed through. */
function makeBlinds(scene: Scene): DynamicTexture {
  const t = tex("tex.blinds", 64, 128, scene);
  const c = ctx(t);
  c.clearRect(0, 0, 64, 128);
  for (let y = 2; y < 126; y += 11) {
    // slat: pale body + brighter top edge (lit by the cove)
    c.fillStyle = "rgba(200, 196, 180, 0.95)";
    c.fillRect(0, y, 64, 8);
    c.fillStyle = "rgba(240, 236, 216, 1)";
    c.fillRect(0, y, 64, 2.2);
    c.fillStyle = "rgba(60, 58, 52, 0.9)";
    c.fillRect(0, y + 8, 64, 1.2);
  }
  t.update();
  return finish(t);
}

/** Damp patch that spreads around a floor drain: radial dark wash with
 * a faintly raised rim, alpha-fading to nothing at the edge. */
function makePuddle(scene: Scene): DynamicTexture {
  const t = tex("tex.puddle", 128, 128, scene);
  const c = ctx(t);
  const g = c.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, "rgba(8, 10, 12, 0.72)");
  g.addColorStop(0.55, "rgba(8, 10, 12, 0.4)");
  g.addColorStop(1, "rgba(10, 12, 14, 0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  t.update();
  return finish(t);
}

/** Soft elliptical occlusion for fixed props where real-time shadows are
 * unavailable on the long corridor lights. The feathered edge avoids the
 * hard sticker outline of a simple dark plane. */
function makeContactShadow(scene: Scene): DynamicTexture {
  const s = 128;
  const t = tex("tex.contactShadow", s, s, scene);
  t.hasAlpha = true;
  const c = ctx(t);
  c.clearRect(0, 0, s, s);
  const g = c.createRadialGradient(s / 2, s / 2, s * 0.08, s / 2, s / 2, s * 0.49);
  g.addColorStop(0, "rgba(10,9,8,0.34)");
  g.addColorStop(0.52, "rgba(10,9,8,0.19)");
  g.addColorStop(1, "rgba(10,9,8,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, s, s);
  return finish(t);
}

/** Volumetric light shaft under a troffer: a pale trapezoid, brightest
 * at the fixture and fading out before the floor. Additive-blended. */
function makeLightShaft(scene: Scene): DynamicTexture {
  const w = 64;
  const h = 256;
  const t = tex("tex.lightShaft", w, h, scene);
  const c = ctx(t);
  c.clearRect(0, 0, w, h);
  const grad = c.createLinearGradient(0, 0, 0, h);
  // A trace of suspended dust, not a visible sheet of glowing fog. The
  // material is additively blended, so its source alpha must stay restrained.
  grad.addColorStop(0, "rgba(255,242,214,0.022)");
  grad.addColorStop(0.4, "rgba(255,240,208,0.009)");
  grad.addColorStop(1, "rgba(255,238,200,0)");
  c.fillStyle = grad;
  c.beginPath();
  c.moveTo(w * 0.32, 0);
  c.lineTo(w * 0.68, 0);
  c.lineTo(w * 0.95, h);
  c.lineTo(w * 0.05, h);
  c.closePath();
  c.fill();
  // soften the side edges so the cone reads gaseous, not sheet-like
  const edge = c.createLinearGradient(0, 0, w, 0);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(0.5, "rgba(0,0,0,1)");
  edge.addColorStop(1, "rgba(0,0,0,0)");
  c.globalCompositeOperation = "destination-in";
  c.fillStyle = edge;
  c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = "source-over";
  t.update();
  t.hasAlpha = true;
  return finish(t);
}

/** Rewrite the airlock terminal contents (called per loop transition). */
export function drawTerminal(
  t: DynamicTexture,
  lines: { header: string; rows: { label: string; value: string; tone?: "ok" | "warn" | "bad" }[] },
): void {
  const c = ctx(t);
  const sz = t.getSize();
  c.scale(sz.width / 512, sz.height / 256);
  c.fillStyle = "#151b22";
  c.fillRect(0, 0, 512, 256);
  c.strokeStyle = "#3a3d40";
  c.lineWidth = 3;
  c.strokeRect(6, 6, 500, 244);
  // lit header band — reads as a powered screen at corridor distance
  c.fillStyle = "#3d2c12";
  c.fillRect(10, 10, 492, 50);
  c.fillStyle = "#e8a33d";
  c.font = "bold 26px ui-monospace, Menlo, monospace";
  c.textAlign = "left";
  c.fillText(lines.header, 26, 48);
  c.fillStyle = "#4a4d52";
  c.fillRect(26, 62, 460, 2);
  lines.rows.forEach((row, i) => {
    const y = 104 + i * 34;
    // long prompt labels get a smaller font so they never clip the bezel
    c.font =
      row.label.length > 24 ? "16px ui-monospace, Menlo, monospace" : "20px ui-monospace, Menlo, monospace";
    c.fillStyle = "#8f8a80";
    c.fillText(row.label, 26, y);
    c.font = "20px ui-monospace, Menlo, monospace";
    const tone =
      row.tone === "ok"
        ? "#7fd4a0"
        : row.tone === "warn"
          ? "#e8a33d"
          : row.tone === "bad"
            ? "#d86a5a"
            : "#c9c6bc";
    // status pill behind the value so the state color reads at distance
    const vw = c.measureText(row.value).width;
    if (row.value) {
      c.fillStyle = "#232a32";
      c.fillRect(480 - vw - 10, y - 18, vw + 16, 26);
      c.fillStyle = tone;
      c.fillRect(480 - vw - 10, y - 18, 3, 26);
    }
    c.fillStyle = tone;
    c.textAlign = "right";
    c.fillText(row.value, 486, y);
    c.textAlign = "left";
  });
  // scanlines — the CRT texture cue
  c.fillStyle = "rgba(0,0,0,0.12)";
  for (let y = 0; y < 256; y += 4) c.fillRect(0, y, 512, 1);
  t.update();
}

/** Vending machine face: backlit brand band over a dark glass column of
 *  product silhouettes. All signage copy stays inside CWA fiction. */
export function makeVendingFace(scene: Scene): DynamicTexture {
  const t = tex("tex.vendingFace", 256, 512, scene);
  drawVendingFace(t);
  return finish(t);
}

/** Repaint the vending face — `empty` leaves the shelves bare with a
 *  printed OUT OF STOCK strip where the brand band's pride used to be. */
export function drawVendingFace(t: DynamicTexture, empty = false, brand = "CWA CANTEEN SERVICES"): void {
  const c = ctx(t);
  c.scale(2, 2); // drawn against a 128×256 reference frame
  // dark glass field
  const glass = c.createLinearGradient(0, 0, 128, 0);
  glass.addColorStop(0, "#0d1114");
  glass.addColorStop(0.5, "#131a1f");
  glass.addColorStop(1, "#0b0e11");
  c.fillStyle = glass;
  c.fillRect(0, 0, 128, 256);
  // brand band — lit header, institutional cyan
  c.fillStyle = "#12333a";
  c.fillRect(0, 0, 128, 30);
  c.fillStyle = "#7fc4cf";
  c.font = "bold 11px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("COLD DISPENSE", 64, 13);
  c.font = "8px Arial, sans-serif";
  c.fillStyle = "#4d7d86";
  c.fillText(brand, 64, 24);
  // product columns: 4 cols × 4 rows of dim bottles/cartons behind glass
  const rng = (i: number) => Math.abs(Math.sin(i * 91.345)) % 1;
  const tones = ["#28465a", "#4a3a28", "#3d4a2d", "#4a2d33", "#2d3d4a"];
  for (let r = 0; r < 4; r++) {
    const y = 44 + r * 38;
    // shelf line
    c.fillStyle = "rgba(180,200,205,0.25)";
    c.fillRect(8, y + 26, 112, 2);
    if (empty) {
      // bare shelf — dusty underside line + a lone stock tag
      c.fillStyle = "rgba(120,130,135,0.12)";
      c.fillRect(10, y + 6, 108, 20);
      c.fillStyle = "rgba(190,190,170,0.5)";
      c.fillRect(14, y + 12, 18, 8);
      continue;
    }
    for (let col = 0; col < 4; col++) {
      const x = 12 + col * 27;
      const h = 18 + Math.floor(rng(r * 7 + col) * 8);
      c.fillStyle = tones[(r + col) % tones.length] ?? "#28465a";
      c.fillRect(x, y + 26 - h, 16, h);
      c.fillStyle = "rgba(220,235,240,0.5)";
      c.fillRect(x + 2, y + 28 - h, 3, 3); // glint
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.fillRect(x, y + 20, 16, 4); // label shadow
    }
  }
  if (empty) {
    c.fillStyle = "rgba(150,60,50,0.85)";
    c.font = "bold 9px Arial, sans-serif";
    c.fillText("OUT OF STOCK — CWA", 64, 208);
  }
  // glass sheen — diagonal highlight
  const sheen = c.createLinearGradient(0, 0, 128, 256);
  sheen.addColorStop(0.35, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(200,225,235,0.10)");
  sheen.addColorStop(0.65, "rgba(255,255,255,0)");
  c.fillStyle = sheen;
  c.fillRect(0, 0, 128, 256);
  // dispense flap at the base
  c.fillStyle = "#07090b";
  c.fillRect(24, 216, 80, 30);
  c.strokeStyle = "#2b3438";
  c.lineWidth = 2;
  c.strokeRect(26, 218, 76, 26);
  t.update();
}

/** Linear fade strip for fake-AO — opaque at `head`, transparent at the
 *  tail. Direction "up" puts the solid edge at v=0 (bottom of a wall). */
export function drawFadeStrip(t: DynamicTexture, dir: "up" | "down"): DynamicTexture {
  // `tex()` defaults to opaque for most surface maps; AO uses the stored
  // alpha as the fade mask and must opt back into transparency.
  t.hasAlpha = true;
  const c = ctx(t);
  c.clearRect(0, 0, 256, 64);
  const g = c.createLinearGradient(0, dir === "up" ? 64 : 0, 0, dir === "up" ? 0 : 64);
  // AO is a broad contact cue, never a painted black band. Keep the peak
  // subtle so the tile color remains visible right down to the skirting.
  g.addColorStop(0, "rgba(255,255,255,0.1)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 64);
  return finish(t);
}

/** Small enamel inventory plate for an individual archive cabinet run. */
export function makeFasciaBand(scene: Scene, label: string): DynamicTexture {
  const t = tex(`tex.cabinetLabel.${label.toLowerCase().replace(/[^a-z0-9]+/g, ".")}`, 1024, 128, scene);
  const c = ctx(t);
  c.fillStyle = "#b4b0a6";
  c.fillRect(0, 0, 1024, 128);
  c.strokeStyle = "#555a5a";
  c.lineWidth = 4;
  c.strokeRect(5, 5, 1014, 118);
  c.fillStyle = "#293236";
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.font = "bold 50px Arial, sans-serif";
  c.fillText(label, 512, 62);
  c.font = "22px Arial, sans-serif";
  c.fillText("RECORD STORAGE · CWA", 512, 98);
  t.update();
  return finish(t);
}

/** LOOP 7 route diagram — the framed schematic panel: a single amber
 *  route line with stops, north up, and a YOU ARE HERE marker near the
 *  intake end. The corridor's memorization anchor. */
export function makeRouteMap(scene: Scene): DynamicTexture {
  const t = tex("tex.routemap", 512, 384, scene);
  drawRouteMap(t);
  return finish(t);
}

/** Paint the LOOP 7 schematic onto an existing DynamicTexture.
 *  `hereStop` is which stop the YOU ARE HERE marker points at — 0 is
 *  baseline (NORTH INTAKE, the loop's start); map.wrong repaints with
 *  a different index so the map claims you are somewhere else. */
export function drawRouteMap(t: DynamicTexture, hereStop = 0): void {
  const c = ctx(t);
  // board
  c.fillStyle = "#1e2124";
  c.fillRect(0, 0, 512, 384);
  c.strokeStyle = "#3a3d42";
  c.lineWidth = 4;
  c.strokeRect(8, 8, 496, 368);
  c.fillStyle = "#c8cdd4";
  c.font = "bold 24px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("INSPECTION LOOP 7", 256, 46);
  c.fillStyle = "#8a9099";
  c.font = "15px Arial, sans-serif";
  c.fillText("MUNICIPAL SERVICES CONCOURSE · LEVEL −2", 256, 72);
  // the route line
  c.strokeStyle = "#d8a045";
  c.lineWidth = 7;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(256, 110);
  c.lineTo(256, 320);
  c.stroke();
  // stops
  const stops: [number, string, boolean][] = [
    [110, "NORTH INTAKE", true],
    [168, "RECORDS WALL", false],
    [232, "JUNCTION S-2", false],
    [320, "INSPECTION POINT", false],
  ];
  c.fillStyle = "#d8a045";
  for (const [y, label] of stops) {
    c.beginPath();
    c.arc(256, y, 8, 0, Math.PI * 2);
    c.fill();
    c.textAlign = "left";
    c.font = "bold 16px Arial, sans-serif";
    c.fillText(label, 286, y + 5);
  }
  // heading marker at the south end
  c.beginPath();
  c.moveTo(244, 336);
  c.lineTo(268, 336);
  c.lineTo(256, 354);
  c.closePath();
  c.fill();
  // YOU ARE HERE just below the claimed stop — baseline points at the
  // intake (stop 0, y 110 → marker row at 132)
  const hereY = stops[hereStop]![0] + 22;
  c.fillStyle = "#c8cdd4";
  c.textAlign = "right";
  c.font = "bold 14px Arial, sans-serif";
  c.fillText("YOU ARE HERE", 236, hereY);
  c.strokeStyle = "#c8cdd4";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(238, hereY - 4);
  c.lineTo(250, hereY - 10);
  c.stroke();
  // filing footnote
  c.fillStyle = "#8a9099";
  c.textAlign = "center";
  c.font = "13px Arial, sans-serif";
  c.fillText("FILE ALL DIVERGENCES AT THE INSPECTION POINT", 256, 372);
  t.update();
}

/** Night staffing rota — the framed duty board near the intake: a typed
 *  table of inspector codes, shift times and clearance marks. */
export function makeRotaBoard(scene: Scene): DynamicTexture {
  const t = tex("tex.rota", 512, 384, scene);
  drawRotaBoard(t);
  return finish(t);
}

/** Paint the duty board. `stamped` adds a big red UNDER REVIEW mark
 *  across the table — rota.stamped's rewrite of a settled document. */
export function drawRotaBoard(t: DynamicTexture, stamped = false): void {
  const c = ctx(t);
  c.fillStyle = "#232629";
  c.fillRect(0, 0, 512, 384);
  c.strokeStyle = "#3d4045";
  c.lineWidth = 4;
  c.strokeRect(6, 6, 500, 372);
  c.fillStyle = "#d8a045";
  c.font = "bold 20px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("ROUTE STAFFING — NIGHT", 256, 36);
  c.fillStyle = "#8a9099";
  c.font = "12px Arial, sans-serif";
  c.fillText("INSPECTION LOOP 7 · ROUTE INTEGRITY DIVISION", 256, 56);
  // table header
  const cols = ["INSPECTOR", "SHIFT", "ROUTE", "CLEARANCE"];
  const xs = [80, 200, 310, 420];
  c.textAlign = "left";
  c.font = "bold 13px Arial, sans-serif";
  c.fillStyle = "#a8adb5";
  cols.forEach((col, i) => c.fillText(col, (xs[i] ?? 0) - 30, 82));
  c.strokeStyle = "#3d4045";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(24, 92);
  c.lineTo(488, 92);
  c.stroke();
  // rows
  const rows: readonly (readonly [string, string, string, string])[] = [
    ["N-104", "22–06", "RESERVE", "FILED"],
    ["N-117", "00–08", "LOOP 7", "ACTIVE"],
    ["N-122", "22–06", "LOOP 9", "FILED"],
    ["N-131", "00–08", "SURFACE", "FILED"],
    ["N-140", "22–06", "LOOP 7", "RELIEF"],
    ["N-147", "00–08", "RESERVE", "STANDBY"],
    ["N-153", "22–06", "LOOP 4", "FILED"],
  ];
  c.font = "13px 'Courier New', monospace";
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    if (!row) continue;
    const y = 112 + r * 30;
    const active = row[3] === "ACTIVE";
    c.fillStyle = active ? "#e8c078" : "#7d838c";
    row.forEach((v, i) => c.fillText(v, (xs[i] ?? 0) - 30, y));
    c.strokeStyle = "#2e3134";
    c.beginPath();
    c.moveTo(24, y + 8);
    c.lineTo(488, y + 8);
    c.stroke();
  }
  // footnote stamp
  c.save();
  c.translate(430, 330);
  c.rotate(-0.18);
  c.strokeStyle = "rgba(216,160,69,0.75)";
  c.lineWidth = 2;
  c.strokeRect(-58, -16, 116, 30);
  c.fillStyle = "rgba(216,160,69,0.75)";
  c.font = "bold 12px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("AUDITED", 0, 4);
  c.restore();
  if (stamped) {
    // the big red review mark, stamped across the middle of the table
    c.save();
    c.translate(256, 196);
    c.rotate(-0.11);
    c.strokeStyle = "rgba(190,62,48,0.85)";
    c.lineWidth = 5;
    c.strokeRect(-172, -34, 344, 66);
    c.fillStyle = "rgba(190,62,48,0.85)";
    c.font = "bold 44px Arial, sans-serif";
    c.textAlign = "center";
    c.fillText("UNDER REVIEW", 0, 15);
    c.restore();
  }
  t.update();
}

/** Corridor service phone face — dark plate, keypad grid, dial card. */
export function makePhoneFace(scene: Scene): DynamicTexture {
  const t = tex("tex.phoneFace", 256, 384, scene);
  const c = ctx(t);
  c.fillStyle = "#151719";
  c.fillRect(0, 0, 256, 384);
  // bevel edge
  c.strokeStyle = "#3d4045";
  c.lineWidth = 4;
  c.strokeRect(4, 4, 248, 376);
  // handset cradle shadow strip left
  c.fillStyle = "#0c0d0f";
  c.fillRect(16, 20, 52, 344);
  c.strokeStyle = "#2c2f33";
  c.lineWidth = 2;
  c.strokeRect(16, 20, 52, 344);
  // label strip
  c.fillStyle = "#1d3a40";
  c.fillRect(84, 20, 156, 30);
  c.fillStyle = "#7fc4cf";
  c.font = "bold 13px Arial, sans-serif";
  c.textAlign = "center";
  c.fillText("INTERNAL", 162, 40);
  // dial card
  c.fillStyle = "#c9c4b2";
  c.fillRect(104, 66, 116, 46);
  c.strokeStyle = "#6a6558";
  c.strokeRect(104, 66, 116, 46);
  c.fillStyle = "#3a3d42";
  c.font = "bold 15px 'Courier New', monospace";
  c.fillText("DIAL 7-700", 162, 88);
  c.font = "9px Arial, sans-serif";
  c.fillText("MAINTENANCE", 162, 104);
  // keypad 3x4
  for (let r = 0; r < 4; r++) {
    for (let col = 0; col < 3; col++) {
      const bx = 104 + col * 42;
      const by = 134 + r * 44;
      c.fillStyle = "#23262a";
      c.fillRect(bx, by, 34, 34);
      c.strokeStyle = "#3d4045";
      c.strokeRect(bx, by, 34, 34);
      c.fillStyle = "#8a9099";
      c.font = "bold 12px Arial, sans-serif";
      const n = r * 3 + col + 1;
      c.fillText(n === 10 ? "*" : n === 11 ? "0" : n === 12 ? "#" : String(n), bx + 17, by + 22);
    }
  }
  // status LED bottom right
  c.fillStyle = "#5a7d62";
  c.fillRect(206, 330, 14, 14);
  c.fillStyle = "#7d838c";
  c.font = "9px Arial, sans-serif";
  c.fillText("LINE", 213, 358);
  t.update();
  return finish(t);
}

// ─── the departure board face — split-flap amber on dead green-black.
// Board content is passed in whole so anomalies can rewrite the same
// texture (notin / flick / dark all draw through drawBoard). ────────
export type BoardContent = { line1: string; line2: string; dead?: boolean };

export const BOARD_BASE: BoardContent = {
  line1: "8  CIRCULAR SERVICE",
  line2: "NEXT TRAIN  23:47",
};

export function makeBoardFace(scene: Scene): DynamicTexture {
  const t = tex("tex.board", 512, 128, scene);
  drawBoard(t, BOARD_BASE);
  return finish(t);
}

/** Paint the board. `dead` leaves the glass black (feed cut). */
export function drawBoard(t: DynamicTexture, d: BoardContent): void {
  const c = ctx(t);
  c.fillStyle = "#070805";
  c.fillRect(0, 0, 512, 128);
  if (d.dead) {
    t.update();
    return;
  }
  // faint split-flap cell ruling
  c.fillStyle = "rgba(255,180,92,0.06)";
  for (let y = 8; y < 128; y += 8) c.fillRect(0, y, 512, 1);
  c.fillStyle = "rgba(255,180,92,0.03)";
  for (let x = 8; x < 512; x += 8) c.fillRect(x, 0, 1, 128);
  c.textAlign = "center";
  c.fillStyle = "#ffb45c";
  c.font = "bold 34px 'Courier New', monospace";
  c.fillText(d.line1, 256, 52);
  c.font = "bold 30px 'Courier New', monospace";
  c.fillText(d.line2, 256, 98);
  t.update();
}

// ─── help-point face plate — emergency intercom label: white HELP
// POINT text on the orange face, small enough to stay a wall decal. ──
export function makeHelpFace(scene: Scene): DynamicTexture {
  const t = tex("tex.helpface", 256, 128, scene);
  const c = ctx(t);
  c.fillStyle = "#c7521f";
  c.fillRect(0, 0, 256, 128);
  c.strokeStyle = "#8c3413";
  c.lineWidth = 6;
  c.strokeRect(4, 4, 248, 120);
  c.fillStyle = "#f5ead8";
  c.textAlign = "center";
  c.font = "bold 40px Arial, sans-serif";
  c.fillText("HELP", 128, 58);
  c.font = "bold 22px Arial, sans-serif";
  c.fillText("POINT", 128, 94);
  t.update();
  return finish(t);
}

/** Worn painted route arrow for the terrazzo decals — cream paint,
 *  chipped through in places. Drawn pointing up (+y); the decal planes
 *  orient it on the floor. Transparent everywhere else. */
export function makeDecalFace(scene: Scene, rand: () => number): DynamicTexture {
  const t = new DynamicTexture("tex.route.decal", { width: 128, height: 192 }, scene, true);
  const c = t.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, 128, 192);
  c.fillStyle = "#d6cdb2";
  // chevron head
  c.beginPath();
  c.moveTo(64, 18);
  c.lineTo(104, 70);
  c.lineTo(80, 70);
  c.lineTo(80, 108);
  c.lineTo(48, 108);
  c.lineTo(48, 70);
  c.lineTo(24, 70);
  c.closePath();
  c.fill();
  // shaft
  c.fillRect(52, 108, 24, 66);
  // wear: punch scuffs + chipped edges back out
  c.globalCompositeOperation = "destination-out";
  for (const [x, y, w, h] of [
    [20, 44, 26, 6],
    [70, 88, 30, 5],
    [40, 120, 20, 7],
    [56, 150, 24, 5],
    [30, 66, 8, 4],
    [92, 58, 10, 5],
  ] as const) {
    c.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 14; i++) {
    const px = 24 + rand() * 80;
    const py = 16 + rand() * 160;
    c.fillRect(px, py, 2 + rand() * 5, 1 + rand() * 3);
  }
  c.globalCompositeOperation = "source-over";
  t.update();
  return t;
}
