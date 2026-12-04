/**
 * window.__nightaudit — deterministic debug/e2e surface.
 * Exposed in every build (harmless in prod; powers the dev overlay + tests).
 */
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Tools } from "@babylonjs/core/Misc/tools";
import "@babylonjs/core/Misc/screenshotTools";
import type { App } from "../app/app";

export interface DebugHandle {
  seed: string;
  engine(): string;
  state(): string;
  loop(): number;
  anomaly(): string | null;
  stability(): number;
  pos(): { x: number; y: number; z: number };
  /** patrolling inspector's z — probe choreography hooks */
  walkerZ(): number;
  /** commuter presence tag for probes */
  commuterMode(): string;
  /** current walk-speed multiplier (pace.dissolves diagnostics) */
  speedScale(): number;
  footstepCount(): number;
  teleport(x: number, y: number, z: number, yaw?: number): void;
  forceAnomaly(id: string | null): void;
  setStability(v: number): void;
  /** look direction */
  look(yaw: number, pitch?: number): void;
  /** current view angles */
  view(): { yaw: number; pitch: number };
  /** synth keydown for e2e movement without pointer lock */
  key(code: string, down: boolean): void;
  fps(): number;
  draws(): number;
  tris(): number;
  /** one-frame active mesh/material breakdown for render-budget audits */
  renderAudit(): {
    totalMeshes: number;
    activeMeshes: number;
    activeTriangles: number;
    drawCalls: number;
    activeByPrefix: [string, number][];
    activeByMaterial: [string, number][];
    sampleNames: string[];
  };
  screenshot(width?: number, height?: number): Promise<string>;
  registry(): string[];
  /** transform + visibility of any scene mesh by name (registry or not) */
  meshInfo(name: string): {
    pos: [number, number, number];
    rot: [number, number, number];
    visible: boolean;
    enabled: boolean;
  } | null;
  /** material slot info for a named mesh — audit helper */
  matInfo(name: string): {
    mat: string;
    albedoTex: string | null;
    albedoReady: boolean;
    diffuseTex: string | null;
    diffuseReady: boolean | null;
    diffuseSample: [number, number, number] | null;
    diffuseColor: [number, number, number] | null;
    alpha: number | null;
    unlit: boolean | null;
    bumpTex: string | null;
    emissiveTex: string | null;
    emissiveR: number | null;
  } | null;
  lightInfo(name: string): {
    intensity: number;
    range: number | null;
    diffuse: [number, number, number] | null;
    enabled: boolean;
  } | null;
  ready: boolean;
}

export function installDebugHandle(app: App): void {
  const refs = () => app.__refs;
  const h: DebugHandle = {
    seed: "",
    ready: true,
    engine: () => refs().rendererKind,
    state: () => app.state,
    loop: () => refs().loop.state.loopIndex,
    anomaly: () => refs().loop.currentAnomaly,
    stability: () => refs().loop.stability.current,
    pos: () => {
      const p = refs().player.position;
      return { x: p.x, y: p.y, z: p.z };
    },
    walkerZ: () => refs().world.ambientWalker.root.position.z,
    commuterMode: () => (refs().world.commuter.isPresent() ? "present" : "absent"),
    speedScale: () => refs().player.speedScale,
    footstepCount: () => refs().player.footstepCount,
    teleport: (x, y, z, yaw) => {
      refs().player.teleport(new Vector3(x, y, z), yaw ?? 0);
    },
    forceAnomaly: (id) => refs().loop.forceAnomaly(id),
    setStability: (v) => refs().loop.stability.set(v),
    look: (yaw, pitch) => {
      // controller owns pitch/yaw state — writing camera.rotation.x alone is
      // stomped by the next sim update
      refs().player.setView(yaw, pitch);
    },
    view: () => ({
      yaw: refs().player.camera.rotation.y,
      pitch: refs().player.camera.rotation.x,
    }),
    key: (code, down) => {
      const ev = new KeyboardEvent(down ? "keydown" : "keyup", { code, bubbles: true });
      window.dispatchEvent(ev);
    },
    fps: () => refs().engine.getFps(),
    draws: () =>
      (refs().scene.getEngine() as unknown as { _drawCalls?: { current: number } })._drawCalls?.current ?? 0,
    tris: () => refs().scene.getActiveIndices() / 3,
    renderAudit: () => {
      const scene = refs().scene;
      const active = scene.getActiveMeshes();
      const prefixes = new Map<string, number>();
      const materials = new Map<string, number>();
      const names: string[] = [];
      for (let i = 0; i < active.length; i++) {
        const mesh = active.data[i]!;
        const nameParts = mesh.name.split(".");
        const prefix = nameParts.slice(0, Math.min(2, nameParts.length)).join(".") || "(unnamed)";
        prefixes.set(prefix, (prefixes.get(prefix) ?? 0) + 1);
        const material = mesh.material?.name ?? "(no material)";
        materials.set(material, (materials.get(material) ?? 0) + 1);
        if (names.length < 80) names.push(mesh.name);
      }
      const top = (counts: Map<string, number>): [string, number][] =>
        [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
      return {
        totalMeshes: scene.meshes.length,
        activeMeshes: active.length,
        activeTriangles: scene.getActiveIndices() / 3,
        drawCalls:
          (scene.getEngine() as unknown as { _drawCalls?: { current: number } })._drawCalls?.current ?? 0,
        activeByPrefix: top(prefixes),
        activeByMaterial: top(materials),
        sampleNames: names,
      };
    },
    screenshot: async (width = 960, height = 600) => {
      return Tools.CreateScreenshotAsync(refs().engine, refs().player.camera, {
        width,
        height,
        precision: 1,
      }) as Promise<string>;
    },
    registry: () => refs().world.registry.names(),
    meshInfo: (name) => {
      const m = refs().scene.getMeshByName(name);
      if (!m) return null;
      const p = m.getAbsolutePosition();
      const r = m.rotation;
      return {
        pos: [p.x, p.y, p.z],
        rot: [r.x, r.y, r.z],
        visible: m.isVisible,
        enabled: m.isEnabled(),
      };
    },
    matInfo: (name) => {
      const m = refs().scene.getMeshByName(name);
      const mat = m?.material;
      if (!mat) return null;
      const std = mat as {
        albedoTexture?: { name?: string; isReady(): boolean };
        diffuseTexture?: {
          name?: string;
          isReady?(): boolean;
          getContext?(): CanvasRenderingContext2D;
          getSize?(): { width: number; height: number };
        };
        diffuseColor?: { r: number; g: number; b: number };
        alpha?: number;
        disableLighting?: boolean;
        bumpTexture?: { name?: string };
        emissiveTexture?: { name?: string };
        emissiveColor?: { r: number };
      };
      return {
        mat: mat.name,
        albedoTex: std.albedoTexture?.name ?? null,
        albedoReady: std.albedoTexture?.isReady() ?? false,
        diffuseTex: std.diffuseTexture?.name ?? null,
        diffuseReady: std.diffuseTexture?.isReady?.() ?? null,
        diffuseSample: (() => {
          const context = std.diffuseTexture?.getContext?.();
          if (!context) return null;
          const size = std.diffuseTexture?.getSize?.();
          const pixel = context.getImageData(
            Math.min(16, (size?.width ?? 17) - 1),
            Math.min(16, (size?.height ?? 17) - 1),
            1,
            1,
          ).data;
          return [pixel[0]!, pixel[1]!, pixel[2]!];
        })(),
        diffuseColor: std.diffuseColor ? [std.diffuseColor.r, std.diffuseColor.g, std.diffuseColor.b] : null,
        alpha: std.alpha ?? null,
        unlit: std.disableLighting ?? null,
        bumpTex: std.bumpTexture?.name ?? null,
        emissiveTex: std.emissiveTexture?.name ?? null,
        emissiveR: std.emissiveColor?.r ?? null,
      };
    },
    lightInfo: (name) => {
      const light = refs().scene.getLightByName(name);
      if (!light) return null;
      const point = light as typeof light & { range?: number };
      const diffuse = light.diffuse;
      return {
        intensity: light.intensity,
        range: point.range ?? null,
        diffuse: diffuse ? [diffuse.r, diffuse.g, diffuse.b] : null,
        enabled: light.isEnabled(),
      };
    },
  };
  Object.defineProperty(h, "seed", { get: () => refs().runSeed, enumerable: true });
  (window as unknown as { __nightaudit: DebugHandle }).__nightaudit = h;
}
