/**
 * App orchestration: engine → world → player → loop → audio → UI.
 * App states: menu (start screen over live scene), playing, paused, results.
 */
import { Scene } from "@babylonjs/core/scene";
import { Color4, Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { DefaultRenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline";
import { SSAO2RenderingPipeline } from "@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline";
import { GlowLayer } from "@babylonjs/core/Layers/glowLayer";
import type { Engine } from "@babylonjs/core/Engines/engine";
import type { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";
import { buildConcourse, LAYOUT, type ConcourseWorld } from "../world/generation/concourse";
import { applyChapterSkin } from "../world/chapterSkin";
import { RngStream } from "../game/state/rng";
import { PlayerController } from "../player/controller";
import { AudioSystem } from "../audio/audioSystem";
import { SaveStore } from "../game/state/save";
import type { Settings } from "../accessibility/settings";
import { AnomalyRegistry } from "../game/anomalies/registry";
import { LoopManager, type LoopState } from "../game/loop/loopManager";
import { Stepper } from "../engine/stepper";
import {
  AutoResolution,
  detectCapabilities,
  resolveTier,
  TIERS,
  type CapabilityReport,
  type TierSpec,
} from "../engine/quality";
import { createRenderer, type RendererKind } from "../engine/renderer";
import { GameUi } from "../ui/screens";
import { buildInspectionRig, prioritizeLocalLights, type InspectionRig } from "../world/lighting/rig";
import { FocusResolver, type Interactable } from "../game/interaction/focus";
import { ALL_ANOMALIES } from "../game/anomalies";
import { EVIDENCE_NOTES, EVIDENCE_PER_RUN, type EvidenceNote } from "../game/progression/evidence";
import { drawNote } from "../world/generation/textures";
import { installDebugHandle } from "../debug/handle";

export type AppState = "boot" | "menu" | "playing" | "paused" | "results";

export interface UrlParams {
  seed: string;
  anomaly: string | null;
  engine: "auto" | "webgl" | "webgpu";
  quality: "auto" | "low" | "medium" | "high" | "ultra";
  practice: boolean;
  debug: boolean;
  e2e: boolean;
}

/** Deterministic per-UTC-day run seed for the daily route. */
export function dailySeed(): string {
  return `daily-${new Date().toISOString().slice(0, 10)}`;
}

export function parseUrl(search: string): UrlParams {
  const q = new URLSearchParams(search);
  const engine = q.get("engine");
  const quality = q.get("quality");
  return {
    seed: q.get("seed") ?? `run-${Math.floor(Math.random() * 1e9).toString(36)}`,
    anomaly: q.get("anomaly"),
    engine: engine === "webgl" || engine === "webgpu" ? engine : "auto",
    quality:
      quality === "low" || quality === "medium" || quality === "high" || quality === "ultra"
        ? quality
        : "auto",
    debug: q.get("debug") === "1" || q.get("debug") === "true",
    e2e: q.get("e2e") === "1",
    practice: q.get("practice") === "1",
  };
}

export class App {
  state: AppState = "boot";
  private engine!: Engine | WebGPUEngine;
  private rendererKind!: RendererKind;
  private scene!: Scene;
  private world!: ConcourseWorld;
  private player!: PlayerController;
  private audio!: AudioSystem;
  private loop!: LoopManager;
  private stepper!: Stepper;
  private ui!: GameUi;
  private save: SaveStore;
  private anomalies = new AnomalyRegistry();
  private caps: CapabilityReport;
  private tier!: TierSpec;
  private readonly autoResolution = new AutoResolution();
  private autoScale = false;
  private idleRenderTime = Infinity;
  private pipeline: DefaultRenderingPipeline | null = null;
  private contactAo: SSAO2RenderingPipeline | null = null;
  private glow: GlowLayer | null = null;
  private rig: InspectionRig | null = null;
  private focus = new FocusResolver();
  private focused: Interactable | null = null;
  private stats = { correct: 0, mistakes: 0 };
  private filed: { name: string; chapter: number }[] = [];
  private missed: { name: string; chapter: number }[] = [];
  private contacts: { name: string; chapter: number }[] = [];
  private lastChapter = 1;
  private runSeed: string;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly uiHost: HTMLElement,
    private readonly params: UrlParams,
  ) {
    this.save = new SaveStore(window.localStorage);
    const settings = this.save.get().settings;
    if (params.engine !== "auto") settings.video.engine = params.engine;
    if (params.quality !== "auto") settings.video.quality = params.quality;
    this.caps = detectCapabilities();
    this.runSeed = params.seed;
    for (const d of ALL_ANOMALIES) this.anomalies.register(d);
  }

  async boot(): Promise<void> {
    const settings = this.save.get().settings;
    const created = await createRenderer(this.canvas, settings.video.engine, this.caps);
    this.engine = created.engine;
    this.rendererKind = created.kind;
    this.tier = this.resolveTierFor(settings);
    this.setBackbufferScale(1);

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.02, 0.025, 0.03, 1);
    this.scene.collisionsEnabled = true;
    // Gameplay input and interaction use explicit rays; Babylon's pointer
    // picking would also traverse the map for every mouse-move event.
    this.scene.skipPointerMovePicking = true;
    this.scene.skipPointerDownPicking = true;
    this.scene.skipPointerUpPicking = true;
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.012;
    this.scene.fogColor = new Color3(0.03, 0.035, 0.04);

    this.world = buildConcourse(this.scene, this.runSeed, {
      reducedMotion: settings.accessibility.reducedMotion,
    });
    this.player = new PlayerController(this.scene, this.canvas, settings);
    this.audio = new AudioSystem(settings, new RngStream("audio.synth", this.runSeed));
    this.rig = buildInspectionRig(this.scene, this.player.camera, this.tier);
    prioritizeLocalLights(this.scene);
    this.applyQuality();

    // airlock terminals are the only interactables in the slice
    for (const side of ["north", "south"] as const) {
      const mesh = this.world.registry.mesh(`al.${side}.terminal`);
      this.focus.register({
        mesh,
        prompt: "ROUTE INTEGRITY TERMINAL",
        onUse: () => {
          const s = this.loop?.state;
          if (!s) return;
          this.ui?.caption(
            `terminal — stability ${s.stability} · loop ${String(s.loopIndex).padStart(2, "0")}`,
            null,
          );
        },
      });
    }
    window.addEventListener("keydown", (e) => {
      if (!e.repeat && this.state === "playing" && e.code === settings.controls.keyInteract) {
        this.focused?.onUse();
      }
    });

    this.ui = new GameUi(this.uiHost, settings, {
      onStart: () => this.startRun(),
      onDaily: () => this.dailyRoute(),
      onPractice: () => this.practiceRoute(),
      onCustom: (seed) => this.customRoute(seed),
      onResume: () => this.resume(),
      onRestart: () => this.restart(),
      onSettingsChanged: () => this.onSettingsChanged(),
      onResetData: () => {
        this.save.resetAll();
        location.reload();
      },
    });
    const day = dailySeed().slice(6);
    this.ui.setDailyLabel(day, this.save.get().progression.dailies.includes(day));
    this.refreshArchive();
    this.spawnEvidence();
    if (created.note) this.ui.setStartNote(created.note, true);
    else if (this.save.consumeResetNotice()) {
      this.ui.setStartNote("Save data on this device was corrupted and has been reset.", true);
    }
    this.ui.show("start");

    this.loop = new LoopManager(
      this.scene,
      this.world,
      this.player,
      this.audio,
      this.save,
      this.anomalies,
      this.runSeed,
      {
        onJudgment: (s) => this.onJudgment(s),
        onContact: (def) => {
          if (!this.contacts.some((c) => c.name === def.displayName)) {
            this.contacts.push({ name: def.displayName, chapter: def.chapter });
          }
        },
        onEnd: (outcome) => this.onEnd(outcome),
        onFade: (opacity, label, tone) => {
          if (opacity > 0) this.ui.veilOn(label, tone);
          else this.ui.veilOff();
        },
      },
      {
        reducedEffects: settings.accessibility.reducedMotion,
        reducedStartle: settings.accessibility.reduceStartle,
        visualCues: settings.accessibility.visualSoundCues,
      },
      this.params.practice,
    );
    if (this.params.anomaly) this.loop.forceAnomaly(this.params.anomaly);
    this.loop.start();
    // menu backdrop: park at the corridor mouth so the start screen (and
    // its attract drift) sits over the lit passage, not the dark spawn
    // vestibule — startRun teleports back before the player takes over
    this.player.teleport(new Vector3(-0.45, 0, 6.5), 0.1);
    // the player's own cadence — footsteps.extra layers a second one on top
    this.player.onFootstep((pos, intensity) => this.audio.playFootstep(pos, intensity));
    // the other inspector's stride — his footsteps are part of normal,
    // a distant softer cadence on the same bus as the player's own
    this.world.ambientWalker.onStep = (pos) => this.audio.playFootstep(pos, 0.5);
    // the commuter's foley — same recipe, quieter: a civilian leaving
    // doesn't tread like the inspector; rustles + sleeper's breath are
    // the small sounds that keep a second presence honest
    this.world.commuter.onStep = (pos) => this.audio.playFootstep(pos, 0.45);
    this.world.commuter.onRustle = (pos, c) => this.audio.playRustle(pos, c);
    this.world.commuter.onBreath = (pos) => this.audio.playBreath(pos, null, 0.3);
    // gamepad: A uses the focused interactable, start toggles pause
    this.player.onPadButton(0, () => {
      if (this.focused && this.state === "playing") this.focused.onUse();
    });
    this.player.onPadButton(9, () => {
      if (this.state === "playing") this.pause();
      else if (this.state === "paused") this.resume();
    });
    // touch-only controls (USE arms via setUsePrompt when a focus exists)
    this.ui.bindTouchHandlers(
      () => {
        if (this.focused && this.state === "playing") this.focused.onUse();
      },
      () => {
        if (this.state === "playing") this.pause();
        else if (this.state === "paused") this.resume();
      },
    );
    this.ui.setStability(this.loop.stability.current);
    this.loop.stability.onChange((v) => this.ui?.setStability(v));

    this.stepper = new Stepper((dt) => this.sim(dt));
    this.engine.runRenderLoop(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      // pad buttons edge-fire every frame — the sim freezes while paused,
      // and resume needs the same button that opened the pause screen
      this.player.pollPadButtons();
      const playing = this.state === "playing";
      if (playing) {
        this.stepper.advance(dt);
        this.updatePresentation();
        if (this.autoScale) {
          const scale = this.autoResolution.sample(dt);
          if (scale !== null) this.setBackbufferScale(scale);
        }
      }
      this.audio.update(dt);
      this.ui.update();
      this.updateDebug(dt);
      this.idleRenderTime += dt;
      // The menu uses a captured background. Keep the live scene available
      // behind secondary panels without rendering it on every display tick.
      if (playing || this.state === "boot" || this.idleRenderTime >= 0.15) {
        this.scene.render();
        this.idleRenderTime = 0;
      }
    });
    window.addEventListener("resize", () => this.engine.resize());

    // audio unlock happens on the first real gesture (start button / click)
    const ambientRng = new RngStream("audio.ambient", this.runSeed);
    const unlock = () => {
      this.audio.unlock();
      this.audio.startAmbience(this.world.anchors.vents, this.world.anchors.junctionMachine, ambientRng, {
        noRumble: this.params.e2e,
        troffers: this.world.anchors.troffers,
        clockPos: this.world.anchors.clock,
        vendPos: this.world.anchors.vend,
        fanScale: () => this.world.fanSpeed,
        zoneLight: (pos) => {
          const z = this.world.zones.find((zn) => pos.z >= zn.z0 && pos.z < zn.z1);
          return z ? Math.min(1, z.point.intensity / 7.6) : 1;
        },
      });
      // a first gesture arriving while paused must not un-mute the scene
      if (this.state === "paused") this.audio.suspend();
      this.audio.onCaption((e) => this.ui?.caption(e.text, e.direction));
      document.removeEventListener("pointerdown", unlock);
      document.removeEventListener("keydown", unlock);
    };
    document.addEventListener("pointerdown", unlock);
    document.addEventListener("keydown", unlock);

    window.addEventListener("keydown", (e) => {
      const pauseKey = this.save.get().settings.controls.keyPause;
      if (e.code === "Escape" || e.code === pauseKey) {
        if (this.state === "playing") this.pause();
        else if (this.state === "paused") this.resume();
      }
    });
    document.addEventListener("pointerlockchange", () => {
      if (!document.pointerLockElement && this.state === "playing") this.pause();
    });

    installDebugHandle(this);
    this.state = "menu";
  }

  private sim(dt: number): void {
    this.player.update(dt);
    this.loop.update(dt);
    this.world.ambientWalker.update(dt, this.player.position);
    this.world.commuter.update(dt, this.player.position, this.world.ambientWalker.root.position);
    this.world.update(dt);
  }

  private updatePresentation(): void {
    this.player.syncCameraLook();
    this.rig?.update();
    this.audio.setListener(this.player.position, this.player.forward());
    const fwd = this.player.camera.getForwardRay().direction;
    this.focused = this.focus.resolve(this.scene, this.player.position, fwd);
    const key = this.save.get().settings.controls.keyInteract;
    this.ui.setUsePrompt(
      this.focused ? this.focus.prompt() : null,
      key.startsWith("Key") ? key.slice(3) : key,
    );
  }

  private startRun(): void {
    // back to the cold open — the menu camera sat at the corridor mouth
    this.player.teleport(LAYOUT.spawn.clone(), LAYOUT.spawnYaw);
    this.ui.show("none");
    this.state = "playing";
    this.lastChapter = 1;
    this.ui.titleCard(
      "EXIT 8",
      this.params.practice ? "PRACTICE ROUTE" : "INSPECTION LOOP 7",
      "file the divergence or walk on — judgment settles at the far end",
    );
    // headless WebKit / permission-denied contexts reject the promise —
    // pointer-lock fallback input keeps working either way
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
  }

  private pause(): void {
    this.state = "paused";
    this.audio.suspend();
    const s = this.loop?.state;
    this.ui.setPauseContext(
      s
        ? `LOOP ${String(s.loopIndex + 1).padStart(2, "0")} · CH ${["I", "II", "III"][s.chapter - 1] ?? "I"} · STABILITY ${s.stability}`
        : "",
    );
    this.ui.show("pause");
    document.exitPointerLock?.();
  }

  private resume(): void {
    this.ui.show("none");
    this.state = "playing";
    this.audio.resume();
    void Promise.resolve(this.canvas.requestPointerLock?.()).catch(() => {});
  }

  private restart(): void {
    // in practice mode, abandoning an in-flight run ends it into a report
    // instead of reloading; from the results screen it just starts fresh
    if (this.params.practice && this.state !== "results" && this.state !== "boot") {
      this.loop.endTraining();
      return;
    }
    // cleanest possible reset: reload with a fresh seed (all state is in
    // the page; the save persists records)
    const u = new URL(location.href);
    u.searchParams.delete("anomaly");
    u.searchParams.set("seed", `run-${Math.floor(Math.random() * 1e9).toString(36)}`);
    location.href = u.toString();
  }

  /** Endless training route — judgments still score, the route never ends. */
  private practiceRoute(): void {
    const u = new URL(location.href);
    u.searchParams.delete("anomaly");
    u.searchParams.set("practice", "1");
    u.searchParams.set("seed", `run-${Math.floor(Math.random() * 1e9).toString(36)}`);
    location.href = u.toString();
  }

  /** Refresh the archive screen from the save — at boot and after pickups. */
  private refreshArchive(): void {
    const p = this.save.get().progression;
    this.ui.setArchiveData(
      {
        runs: p.runsCompleted,
        secured: p.routesSecured,
        best: p.bestStability,
        logged: p.anomaliesLogged,
        falseClears: p.falseClears,
        falseAlarms: p.falseAlarms,
        dailies: p.dailies.length,
        bestPass: p.bestPass,
      },
      p.discovered,
      EVIDENCE_NOTES.map((n) => ({
        title: n.title,
        lines: n.lines,
        found: p.discoveries.includes(n.id),
      })),
    );
  }

  /** Seeded field notes — only unfiled ones spawn, up to EVIDENCE_PER_RUN. */
  private spawnEvidence(): void {
    const rng = new RngStream("evidence", this.runSeed);
    const unfiled = EVIDENCE_NOTES.filter((n) => !this.save.get().progression.discoveries.includes(n.id));
    for (let i = unfiled.length - 1; i > 0; i--) {
      const j = rng.int(0, i + 1);
      [unfiled[i], unfiled[j]] = [unfiled[j]!, unfiled[i]!];
    }
    for (const note of unfiled.slice(0, EVIDENCE_PER_RUN)) this.spawnNote(note);
  }

  private spawnNote(note: EvidenceNote): void {
    const mesh = CreatePlane(`evidence.${note.id}`, { width: 0.24, height: 0.33 }, this.scene);
    mesh.position.copyFrom(note.pos);
    mesh.rotation.copyFrom(note.rot);
    const t = new DynamicTexture(`tex.${note.id}`, { width: 384, height: 528 }, this.scene, true);
    drawNote(t, { title: note.title, lines: note.lines });
    t.update();
    const mat = new StandardMaterial(`mat.${note.id}`, this.scene);
    mat.diffuseTexture = t;
    mat.emissiveTexture = t; // dark-zone readability — same trap as the posters
    mat.emissiveColor = new Color3(0.32, 0.32, 0.32);
    mat.disableLighting = false;
    mesh.material = mat;
    this.focus.register({
      mesh,
      prompt: `FIELD NOTE — ${note.title}`,
      onUse: () => this.collectEvidence(note, mesh),
    });
  }

  private collectEvidence(note: EvidenceNote, mesh: AbstractMesh): void {
    mesh.setEnabled(false);
    if (this.focused?.mesh === mesh) this.focused = null;
    this.save.update((d) => {
      if (!d.progression.discoveries.includes(note.id)) d.progression.discoveries.push(note.id);
    });
    this.audio.playChime(note.pos);
    this.ui.caption(`FIELD NOTE FILED — ${note.title}`, null);
    this.refreshArchive();
  }

  /** The daily route — one deterministic seed per UTC day, same for everyone. */
  private dailyRoute(): void {
    const u = new URL(location.href);
    u.searchParams.delete("anomaly");
    u.searchParams.set("seed", dailySeed());
    location.href = u.toString();
  }

  /** A named shift code — same seed, same route, shareable. */
  private customRoute(seed: string): void {
    if (!seed) return;
    const u = new URL(location.href);
    u.searchParams.delete("anomaly");
    u.searchParams.delete("practice");
    u.searchParams.set("seed", seed);
    location.href = u.toString();
  }

  private onJudgment(s: LoopState): void {
    if (s.judgment?.correct) this.stats.correct += 1;
    else this.stats.mistakes += 1;
    // a correct retreat files the active divergence into the route log
    if (s.judgment?.correct && s.activeAnomaly) {
      const def = this.anomalies.get(s.activeAnomaly);
      if (!this.filed.some((f) => f.name === def.displayName)) {
        this.filed.push({ name: def.displayName, chapter: def.chapter });
      }
    }
    // a wrong call while one was in play is a miss — the report names it
    if (s.judgment && !s.judgment.correct && s.activeAnomaly) {
      const def = this.anomalies.get(s.activeAnomaly);
      if (!this.missed.some((f) => f.name === def.displayName)) {
        this.missed.push({ name: def.displayName, chapter: def.chapter });
      }
    }
    // practice mode tells you what the truth was — that's the training
    if (this.params.practice && s.judgment) {
      const name = s.activeAnomaly ? this.anomalies.get(s.activeAnomaly).displayName : null;
      const msg = s.judgment.correct
        ? name
          ? `DIVERGENCE FILED — ${name}`
          : "ROUTE CLEAR — nothing to file"
        : name
          ? `MISSED — ${name} was in play`
          : "FALSE FILING — route was clear";
      this.ui.caption(msg, null);
    }
    this.ui.setLoopIndex(s.loopIndex + 1);
    // competence unlocks the next chapter — mark the promotion, softly
    if (s.chapter > this.lastChapter) {
      this.lastChapter = s.chapter;
      this.audio.playAdvance();
    }
    this.ui.setChapter(s.chapter);
    applyChapterSkin(this.world, s.chapter);
  }

  private onEnd(outcome: "secure" | "lost" | "practice"): void {
    this.state = "results";
    document.exitPointerLock?.();
    // lift any fade the ending left up (secure's white walk-out)
    this.ui.veilOff();
    // stamp the daily route if this run was one
    if (this.runSeed.startsWith("daily-")) {
      const day = this.runSeed.slice(6);
      this.save.update((d) => {
        if (!d.progression.dailies.includes(day)) d.progression.dailies.push(day);
      });
    }
    const prog = this.save.get().progression;
    const discovered = prog.discovered.length;
    // a complete dossier upgrades a secured route to the investigative ending
    const dossier = prog.discoveries.length >= EVIDENCE_NOTES.length;
    const investigative = outcome === "secure" && dossier;
    this.audio.playEnding(investigative ? "investigative" : outcome);
    if (investigative && !prog.endings.includes("investigative")) {
      this.save.update((d) => {
        d.progression.endings.push("investigative");
      });
    }
    this.ui.showResults(outcome, this.loop.state, {
      loops: this.loop.state.loopIndex,
      correct: this.stats.correct,
      mistakes: this.stats.mistakes,
      discovered,
      filed: this.filed,
      missed: this.missed,
      contacts: this.contacts,
      practice: outcome === "practice",
      ending: investigative ? "investigative" : outcome === "secure" ? "standard" : "lost",
      notes: `${prog.discoveries.length}/${EVIDENCE_NOTES.length}`,
    });
  }

  private onSettingsChanged(): void {
    const s = this.save.get().settings;
    this.player.camera.fov = (s.video.fov * Math.PI) / 180;
    this.applyQuality();
    this.audio.applyVolumes();
    this.loop?.setAnomalyContext({
      reducedEffects: s.accessibility.reducedMotion,
      reducedStartle: s.accessibility.reduceStartle,
      visualCues: s.accessibility.visualSoundCues,
    });
    this.save.persist();
  }

  /** e2e pins the cheapest tier for deterministic software-GL runs. */
  private resolveTierFor(s: Settings): TierSpec {
    if (this.params.e2e && this.params.quality === "auto") return TIERS.low;
    return TIERS[resolveTier(s.video.quality, this.caps)];
  }

  private setBackbufferScale(adaptiveFactor: number): void {
    const video = this.save.get().settings.video;
    const baseScale = Math.max(1 / this.tier.maxPixelRatio, this.tier.hardwareScaling / video.renderScale);
    this.engine.setHardwareScalingLevel(baseScale * adaptiveFactor);
  }

  private applyQuality(): void {
    const s = this.save.get().settings;
    this.tier = this.resolveTierFor(s);
    this.rig?.setTier(this.tier);
    this.autoScale = !this.params.e2e && s.video.quality === "auto";
    this.autoResolution.reset();
    this.setBackbufferScale(1);
    // post pipeline per tier
    if (this.tier.post && !this.pipeline) {
      this.pipeline = new DefaultRenderingPipeline("drp", true, this.scene, [this.player.camera]);
      this.pipeline.bloomEnabled = true;
      this.pipeline.bloomThreshold = 0.92;
      this.pipeline.bloomWeight = 0.06;
      this.pipeline.fxaaEnabled = this.rendererKind === "webgl2";
      // Keep the architectural materials legible without a cinematic camera
      // treatment; surface grain belongs in the materials, not a screen overlay.
      this.pipeline.grainEnabled = false;
      this.pipeline.sharpenEnabled = false;
      this.pipeline.chromaticAberrationEnabled = false;
      this.pipeline.imageProcessing.toneMappingEnabled = true;
      this.pipeline.imageProcessing.exposure = 0.92;
      this.pipeline.imageProcessing.contrast = 1.06;
      this.pipeline.imageProcessing.vignetteEnabled = false;
    } else if (!this.tier.post && this.pipeline) {
      this.pipeline.dispose();
      this.pipeline = null;
    }
    // Screen-space contact shading gives tile joints, fixture recesses and
    // wall-floor joins real depth on desktop tiers. Half-resolution AO keeps
    // the extra depth/normal passes bounded; low and medium retain their
    // existing lightweight pipelines.
    if (this.tier.post && SSAO2RenderingPipeline.IsSupported && !this.contactAo) {
      this.contactAo = new SSAO2RenderingPipeline(
        "fx.contactAo",
        this.scene,
        { ssaoRatio: 0.5, blurRatio: 0.5 },
        [this.player.camera],
      );
      this.contactAo.totalStrength = 0.62;
      this.contactAo.radius = 0.55;
      this.contactAo.samples = 8;
      this.contactAo.base = 0.58;
      this.contactAo.maxZ = 8;
    } else if (!this.tier.post && this.contactAo) {
      this.contactAo.dispose();
      this.contactAo = null;
    }
    // medium tier gets the single cheap pass instead of the pipeline:
    // a gentle GlowLayer so troffers/signage/readouts bloom into the
    // dark without the grain/CA/vignette stack
    if (this.tier.tier === "medium" && !this.glow) {
      this.glow = new GlowLayer("fx.glow", this.scene, {
        mainTextureRatio: 0.5,
        blurKernelSize: 48,
      });
      this.glow.intensity = 0.32;
    } else if (this.tier.tier !== "medium" && this.glow) {
      this.glow.dispose();
      this.glow = null;
    }
    this.applyAccessibility();
  }

  /** accessibility toggles that reach into the world, not just UI */
  private applyAccessibility(): void {
    const hc = this.save.get().settings.accessibility.highContrastCommitZones;
    const m = this.world?.materials.commitmentStripe;
    if (m) {
      // base: dim amber dash; boosted: near-white amber with hot emissive
      m.emissiveColor = hc ? new Color3(1, 0.74, 0.3) : new Color3(0.9, 0.62, 0.24).scale(0.9);
      m.diffuseColor = hc ? new Color3(0.9, 0.8, 0.6) : new Color3(0.36, 0.3, 0.2);
    }
  }

  private debugOn = false;
  private fpsAvg = 0;
  private updateDebug(dt: number): void {
    this.fpsAvg = this.fpsAvg * 0.95 + (1 / Math.max(dt, 1e-4)) * 0.05;
    if (!this.debugOn) return;
    const draws = this.scene.getEngine()._drawCalls?.current ?? 0;
    this.ui.setDebugText(
      `engine ${this.rendererKind} · tier ${this.tier.tier}\n` +
        `seed ${this.runSeed}\n` +
        `loop ${this.loop.state.loopIndex} · phase ${this.loop.phaseNow}\n` +
        `anomaly ${this.loop.currentAnomaly ?? "—"}\n` +
        `stability ${this.loop.stability.current}\n` +
        `fps ${this.fpsAvg.toFixed(0)} · draws ${draws}`,
    );
  }

  setDebug(on: boolean): void {
    this.debugOn = on;
    this.ui.setDebug(on);
  }

  // surface for the debug handle
  get __refs() {
    return {
      engine: this.engine,
      rendererKind: this.rendererKind,
      scene: this.scene,
      world: this.world,
      player: this.player,
      loop: this.loop,
      save: this.save,
      ui: this.ui,
      app: this,
      spawn: LAYOUT.spawn,
      runSeed: this.runSeed,
    };
  }
}
