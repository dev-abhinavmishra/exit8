/**
 * The commuter — a second ambient presence, BASELINE like the walker.
 * He is a civilian waiting on the mid-corridor bench: present on most
 * loops but not all of them, always seated reading a folded paper,
 * always glancing up when you pass close. His habits are learnable —
 * so a commuter who stands, stares, or leaves the wrong thing behind
 * is a divergence.
 */
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { buildFigure, type Figure } from "../figures";
import type { MaterialSet } from "../materials/library";
import { roundedBox } from "./kit";
import type { WorldRegistry } from "../registry";

export interface Commuter {
  /** per-frame baseline motion — head turns to a close passerby;
   *  walkerPos feeds the passing-greeting: as the inspector crosses the
   *  bench he lifts his chin and dips the paper — a learned baseline
   *  courtesy (never returned). */
  update(dt: number, playerPos?: Vector3, walkerPos?: Vector3): void;
  /** anomalies may suppress the passing-greeting (commuter.ignores) */
  setGreetEnabled(on: boolean): void;
  /** baseline departure — he finishes his read, gathers paper + bag,
   *  and walks out through the south airlock (the door opens for him).
   *  `at` = seconds of corridor-open time; `north` walks him to the
   *  sealed north end instead (anomaly); `speed` multiplies stride.
   *  null suppresses the scheduled beat (commuter.stays). */
  setDepart(opts: { at: number; north?: boolean; speed?: number } | null): void;
  /** freeze/unfreeze mid-departure — the walk, his stride, the clock */
  setDepartHold(h: boolean): void;
  /** departure phase for anomaly choreographers */
  departState(): "none" | "gather" | "walk" | "wait" | "gone";
  /** app pulses the south door while this reads true */
  readonly wantsDoor: boolean;
  /** per-loop rebaseline: seat him (or not), or stand him at the
   * departure board checking times — or dozing upright on the bench,
   * a third learnable habit (no greet, no glance, breathing bob) */
  reset(present: boolean, mode?: "seat" | "board" | "doze"): void;
  /** mid-loop slide into sleep — he starts seated/reading and sinks
   * into the doze over ~2.5s (commuter.doze.mid) */
  startDoze(): void;
  /** anomaly owns the pose writes this loop — commuter.update returns
   *  early once depart handling is done (startle/deadsleep/stands) */
  setDozePoseLock(h: boolean): void;
  /** allow the passing-greeting while dozing — he nods at the
   * inspector IN HIS SLEEP (commuter.deadsleep) */
  setDozeGreetAllowed(on: boolean): void;
  /** per-stride step callback during departure walks — the app wires
   *  playFootstep at ~0.45; anomalies may swap it (walkSilence pattern) */
  onStep?: ((pos: Vector3) => void) | undefined;
  /** soft-goods foley — page turns + the bag gather; the app wires
   *  playRustle, and the call site passes the caption (null = none) */
  onRustle?: (pos: Vector3, caption: string | null) => void;
  /** slow doze breathing every other cycle (~8.4s) — the app wires
   *  playBreath at low gain, no caption (ambient texture, not a tell) */
  onBreath?: (pos: Vector3) => void;
  /** the give-way on his departure walk — he halts for a body planted
   *  in his lane (the walker's courtesy, learned). Anomalies rewrite
   *  the rules: enabled=false walks through you; hold=true latches
   *  the halt forever; detour=true swings wide to the east lane
   *  instead of stopping; lane/near/far reshape the window (brush
   *  past inches away, or halt absurdly far off). null restores. */
  setGiveWay(
    opts: {
      enabled?: boolean;
      lane?: number;
      near?: number;
      far?: number;
      hold?: boolean;
      detour?: boolean;
    } | null,
  ): void;
  /** true while the give-way has him halted (anomaly choreographers) */
  giveWayBlocked(): boolean;
  /** anomaly handle — the figure root (position/rotation/enabled) */
  root: TransformNode;
  /** figure pivots (hips, arms, headPivot) for anomaly posing */
  fig: Figure;
  isPresent(): boolean;
}

const SEAT_X = -1.67;
const SEAT_Z = 33.3;
const SEAT_Y = -0.37;

export function buildCommuter(
  scene: Scene,
  root: TransformNode,
  _mats: MaterialSet,
  registry: WorldRegistry,
): Commuter {
  // civilian read: the shared inspector body minus the Authority kit —
  // no hi-vis band, no peaked cap, no ID card. At a glance he is not
  // one of them; at memorization distance he is still a real person.
  const fig = buildFigure(scene, root, "commuter.fig", { kind: "inspector", civilian: true });
  const g = fig.root;
  registry.register("commuter", g);
  for (const m of g.getChildMeshes()) {
    if (m.name.includes(".stripe") || m.name.includes(".cap.") || m.name.includes(".idcard")) {
      m.setEnabled(false);
    }
  }
  const hips = fig.hips;
  const arms = fig.arms;
  const head = fig.headPivot;

  // the folded paper he always holds — grey newsprint sheet, faint
  // column rule so it reads as print at two metres
  const paperMat = new StandardMaterial("commuter.paper", scene);
  const pt = new DynamicTexture("tex.commuter.paper", { width: 256, height: 192 }, scene, true);
  paintCommuterPaper(pt);
  paperMat.diffuseTexture = pt;
  paperMat.specularColor = new Color3(0.02, 0.02, 0.02);
  paperMat.backFaceCulling = false;
  const paper = CreatePlane("commuter.paper.sheet", { width: 0.38, height: 0.26 }, scene);
  paper.material = paperMat;
  paper.parent = g;
  registry.register("commuter.paper", paper);

  // his bag — a soft satchel parked at his feet on the bench end
  const bagMat = new StandardMaterial("commuter.bag", scene);
  bagMat.diffuseColor = new Color3(0.14, 0.11, 0.08);
  bagMat.specularColor = new Color3(0.03, 0.03, 0.03);
  const bag = roundedBox("commuter.bag", 0.31, 0.24, 0.15, bagMat, scene, root, 5);
  const seam = new StandardMaterial("commuter.bag.trim", scene);
  seam.diffuseColor = new Color3(0.25, 0.17, 0.085);
  const flap = roundedBox("commuter.bag.flap", 0.302, 0.15, 0.028, seam, scene, bag, 4);
  flap.position.set(0, 0.035, 0.071);
  for (const x of [-0.092, 0.092]) {
    const strap = roundedBox(`commuter.bag.strap.${x}`, 0.022, 0.129, 0.014, bagMat, scene, bag, 3);
    strap.position.set(x, 0.011, 0.09);
  }
  const handle = roundedBox("commuter.bag.handle", 0.106, 0.018, 0.022, seam, scene, bag, 4);
  handle.position.y = 0.154;
  for (const x of [-0.047, 0.047]) {
    const mount = roundedBox(`commuter.bag.mount.${x}`, 0.018, 0.043, 0.024, seam, scene, bag, 3);
    mount.position.set(x, 0.134, 0);
  }
  registry.register("commuter.bag", bag);

  let present = true;
  let mode: "seat" | "board" | "doze" = "seat";
  let dozeTransT = -1; // <0 = settled into the doze pose already
  let poseLocked = false;
  let dozeGreetAllowed = false;
  let breathT = 0;
  let greetEnabled = true;
  let greeted = false;
  let greetT = 0;
  let lookT = 0;
  let pageT = 0;
  let pageTurnT = 0;
  // the commute's end — a timed baseline exit: gather, then walk the
  // west lane to the airlock; anomalies retarget (north = the sealed
  // end), hurry (speed), or hold him mid-stride
  let depart: { at: number; north: boolean; speed: number } | null = null;
  let departPhase: "none" | "gather" | "walk" | "wait" | "gone" = "none";
  let departHold = false;
  let departClock = 0;
  let gatherT = 0;
  let walkT = 0;
  const giveWayBase = { enabled: true, lane: 0.85, near: 0.25, far: 1.15, hold: false, detour: false };
  let giveWay = { ...giveWayBase };
  let holdLatch = false;
  let blockedNow = false;
  let detouring = false;
  let lastStepPh = 0;
  let lastBreathPh = -1;
  let doorWanted = false;

  const seat = () => {
    // seated on the bench end nearest the walkway, facing out — thighs
    // forward off the seat, torso upright, head bowed over the paper
    g.position.set(SEAT_X, SEAT_Y, SEAT_Z);
    g.rotation.set(0, Math.PI / 2 - 0.15, 0);
    for (const knee of fig.knees) knee.rotation.x = 1.45;
    fig.elbows[0]!.rotation.x = -0.79;
    fig.elbows[1]!.rotation.x = -0.74;
    arms[0]!.rotation.z = 0.25;
    arms[1]!.rotation.z = -0.25;
    hips[0]!.rotation.x = -1.45;
    hips[1]!.rotation.x = -1.5;
    arms[0]!.rotation.x = -0.62;
    arms[1]!.rotation.x = -0.7;
    head.rotation.set(0.42, 0.05, 0);
    paper.position.set(0.015, 1.14, 0.445);
    paper.rotation.set(Math.PI / 2 - 0.41, Math.PI, 0.055);
    bag.position.set(SEAT_X - 0.05, 0.126, SEAT_Z + 0.44);
    bag.rotation.y = 0.3;
  };

  const doze = () => {
    seat();
    // seated like seat() but sunk: chin to chest, arms slack, paper
    // slid to the lap edge — asleep upright
    g.position.set(SEAT_X, SEAT_Y, SEAT_Z);
    g.rotation.set(0.04, Math.PI / 2 - 0.15, 0);
    hips[0]!.rotation.x = -1.4;
    hips[1]!.rotation.x = -1.45;
    arms[0]!.rotation.x = -0.35;
    arms[1]!.rotation.x = -0.32;
    head.rotation.set(0.85, 0.08, 0.06);
    paper.position.set(0.035, 0.91, 0.39);
    paper.rotation.set(Math.PI / 2 - 0.22, Math.PI, 0.18);
    bag.position.set(SEAT_X - 0.05, 0.126, SEAT_Z + 0.44);
    bag.rotation.y = 0.3;
  };

  const atBoard = () => {
    // standing north of the departure board at z40, tipped back to
    // read the flaps, paper folded under his arm, bag left at the seat
    g.position.set(0.35, 0, 38.7);
    for (const joint of [...fig.knees, ...fig.elbows, ...arms]) joint.rotation.setAll(0);
    g.rotation.set(0, 0.08, 0);
    hips[0]!.rotation.x = 0;
    hips[1]!.rotation.x = 0;
    arms[0]!.rotation.x = -0.45;
    arms[1]!.rotation.x = -0.1;
    head.rotation.set(-0.38, 0.02, 0);
    paper.position.set(-0.23, 0.91, 0.17);
    paper.rotation.set(-0.9, Math.PI, 0.4);
    bag.position.set(SEAT_X - 0.05, 0.126, SEAT_Z + 0.44);
    bag.rotation.y = 0.3;
  };

  const bagGrip = new Vector3(0, -0.34, 0.02);
  const carryBag = () => {
    const hand = fig.elbows[1]!;
    Vector3.TransformCoordinatesToRef(bagGrip, hand.computeWorldMatrix(true), bag.position);
    bag.position.y -= 0.153;
    bag.rotation.y = g.rotation.y;
  };

  const api: Commuter = {
    root: g,
    fig,
    isPresent: () => present,
    reset(p: boolean, m: "seat" | "board" | "doze" = "seat") {
      present = p;
      mode = m;
      g.setEnabled(p);
      bag.setEnabled(p);
      paper.setEnabled(p);
      depart = null;
      departPhase = "none";
      departHold = false;
      departClock = 0;
      gatherT = 0;
      walkT = 0;
      lastStepPh = 0;
      lastBreathPh = -1;
      giveWay = { ...giveWayBase };
      holdLatch = false;
      blockedNow = false;
      detouring = false;
      doorWanted = false;
      dozeTransT = -1;
      poseLocked = false;
      dozeGreetAllowed = false;
      breathT = 0;
      greetEnabled = true;
      greeted = false;
      greetT = 0;
      lookT = 0;
      pageT = 0;
      pageTurnT = 0;
      if (m === "board") atBoard();
      else if (m === "doze") doze();
      else seat();
    },
    startDoze() {
      if (mode === "seat") {
        mode = "doze";
        dozeTransT = 2.5;
      }
    },
    setDozePoseLock(h: boolean) {
      poseLocked = h;
    },
    setDozeGreetAllowed(on: boolean) {
      dozeGreetAllowed = on;
    },
    setDepart(opts) {
      depart = opts ? { at: opts.at, north: opts.north === true, speed: opts.speed ?? 1 } : null;
    },
    setDepartHold(h: boolean) {
      departHold = h;
    },
    setGiveWay(opts) {
      giveWay = opts ? { ...giveWayBase, ...opts } : { ...giveWayBase };
      holdLatch = false;
      blockedNow = false;
      detouring = false;
    },
    giveWayBlocked: () => blockedNow,
    departState: () => departPhase,
    get wantsDoor() {
      return doorWanted;
    },
    setGreetEnabled(on: boolean) {
      greetEnabled = on;
    },
    update(dt: number, playerPos?: Vector3, walkerPos?: Vector3) {
      if (!present || !playerPos) return;
      // the departure takes the frame once it starts — a man leaving
      // doesn't greet, glance, or turn pages
      if (departPhase !== "none" && departPhase !== "gone") {
        if (departHold) return;
        if (departPhase === "gather") {
          gatherT += dt;
          const lift = Math.min(1, gatherT / 1.5);
          // paper folds down to the lap, chin comes off the page —
          // the read of a man winding up his sit
          paper.rotation.x = Math.PI / 2 - 0.41 + lift * 0.45;
          paper.position.y = 1.14 - lift * 0.22;
          const rise = Math.max(0, (lift - 0.4) / 0.6);
          const stand = rise * rise * (3 - 2 * rise);
          g.position.y = SEAT_Y * (1 - stand);
          for (let i = 0; i < 2; i++) {
            hips[i]!.rotation.x = -1.46 * (1 - stand);
            fig.knees[i]!.rotation.x = 1.45 * (1 - stand);
            fig.elbows[i]!.rotation.x = -0.76 * (1 - stand);
            arms[i]!.rotation.z = (i === 0 ? 0.25 : -0.25) * (1 - stand);
          }
          head.rotation.x = 0.42 - lift * 0.3;
          if (gatherT >= 1.5) {
            departPhase = "walk";
            walkT = 0;
            // to his feet
            hips[0]!.rotation.x = 0;
            hips[1]!.rotation.x = 0;
            arms[0]!.rotation.x = -0.15;
            arms[1]!.rotation.x = -0.15;
            head.rotation.set(0.12, 0, 0);
            g.position.y = 0;
          }
          return;
        }
        if (departPhase === "walk") {
          const dir = depart!.north ? -1 : 1;
          const speed = 0.68 * depart!.speed;
          const p = g.position;
          // the give-way — a body planted in his lane ahead halts him
          // a stride short (the walker's courtesy, learned by habit);
          // anomalies reshape the window or exempt him entirely
          const pdz = (playerPos.z - p.z) * dir;
          const pdx = Math.abs(playerPos.x - p.x);
          const inLane = giveWay.enabled && pdx < giveWay.lane && pdz > giveWay.near && pdz < giveWay.far;
          if (inLane && giveWay.hold) holdLatch = true;
          detouring = giveWay.detour && (inLane || (detouring && pdz > -0.7 && pdz < giveWay.far));
          blockedNow = !detouring && (inLane || holdLatch);
          if (detouring) {
            // wide berth instead of a halt — he swings to the east
            // lane and keeps walking, never breaking stride
            p.x += (0.55 - p.x) * Math.min(1, dt * 2.4);
            p.z += dir * speed * dt;
          } else if (blockedNow) {
            // halted a stride out: settle the limbs, lift his chin
            // off the route, and watch the reason he's waiting
            for (const a of [...hips, ...arms, ...fig.knees]) a.rotation.x *= 0.85;
            p.y = 0;
            const hx = playerPos.x - p.x;
            const hz = playerPos.z - p.z;
            const raw = Math.atan2(hx, hz) - g.rotation.y;
            const hyaw = Math.atan2(Math.sin(raw), Math.cos(raw));
            head.rotation.y = head.rotation.y * 0.88 + hyaw * 0.12;
            head.rotation.x += (0.06 - head.rotation.x) * 0.12;
            paper.position.set(-0.16, 1.08, dir * 0.05);
            carryBag();
            return;
          } else {
            // cross to the west lane first, then straight down the route
            p.x += (-0.55 - p.x) * Math.min(1, dt * 2.4);
            p.z += dir * speed * dt;
          }
          walkT += dt * Math.sqrt(depart!.speed);
          const bob = Math.abs(Math.sin(walkT * 2.8)) * 0.018;
          p.y = bob;
          const swing = Math.sin(walkT * 2.8);
          // footfalls on the same π-phase clock as the walker's —
          // his stride reads at the corridor's ordinary cadence
          const ph = Math.floor((walkT * 2.8) / Math.PI);
          if (ph !== lastStepPh) {
            lastStepPh = ph;
            api.onStep?.(g.position);
          }
          hips[0]!.rotation.x = swing * 0.5;
          hips[1]!.rotation.x = -swing * 0.5;
          arms[0]!.rotation.x = -swing * 0.28;
          arms[1]!.rotation.x = swing * 0.28;
          fig.knees[0]!.rotation.x = Math.max(0, swing) * 0.3;
          fig.knees[1]!.rotation.x = Math.max(0, -swing) * 0.3;
          g.rotation.y = dir > 0 ? 0 : Math.PI;
          // paper tucked under the near arm (local — it rides g),
          // bag carried at his side (root-level, world coords)
          paper.position.set(-0.16, 1.08, dir * 0.05);
          paper.rotation.set(-1.2, 0, 0.3);
          carryBag();
          doorWanted = !depart!.north && p.z > 49;
          if (!depart!.north && p.z > 56.5) {
            // through the inner door and off the route
            departPhase = "gone";
            doorWanted = false;
            g.setEnabled(false);
            bag.setEnabled(false);
            paper.setEnabled(false);
          } else if (depart!.north && p.z < 6.5) {
            // the north end never opens — he stands facing it
            departPhase = "wait";
            p.y = 0;
            for (const knee of fig.knees) knee.rotation.x = 0;
            g.rotation.y = Math.PI;
            hips[0]!.rotation.x = 0;
            hips[1]!.rotation.x = 0;
            arms[0]!.rotation.x = -0.12;
            arms[1]!.rotation.x = -0.12;
            head.rotation.x = -0.1;
            paper.position.set(-0.16, 1.08, -0.05);
            carryBag();
          }
          return;
        }
        if (departPhase === "wait") return; // stands at the sealed end
      }
      if (depart && mode === "seat") {
        departClock += dt;
        if (departClock >= depart.at && departPhase === "none") {
          departPhase = "gather";
          gatherT = 0;
          api.onRustle?.(g.position, "he gathers his things");
        }
      }
      // the passing-greeting: the inspector crossing the bench z gets a
      // chin-lift and a dipped paper. Fires once per pass, re-arms when
      // he is clear of the bench again.
      if (greetEnabled && (mode === "seat" || (mode === "doze" && dozeGreetAllowed)) && walkerPos) {
        if (!greeted && Math.abs(walkerPos.z - 33.3) < 1.4) {
          greetT = 1.15;
          greeted = true;
        } else if (Math.abs(walkerPos.z - 33.3) > 2.6) {
          greeted = false;
        }
      }
      if (greetT > 0) {
        greetT -= dt;
        const lift = Math.min(1, (1.15 - greetT) * 4) * Math.min(1, greetT * 3);
        head.rotation.x = 0.42 - lift * 0.55; // chin up, off the page
        paper.position.y = 1.14 - lift * 0.08;
        paper.rotation.x = Math.PI / 2 - 0.41 + lift * 0.2;
        return; // the greeting holds his pose for its beat
      }
      // a man asleep doesn't greet, glance, or turn pages — only
      // breathes; the pose-lock variant hands every write to the anomaly
      if (mode === "doze") {
        if (poseLocked) return;
        breathT += dt;
        const sink = dozeTransT >= 0 ? 1 - Math.max(0, dozeTransT) / 2.5 : 1;
        if (dozeTransT >= 0) {
          dozeTransT -= dt;
          // slide from the reading pose into the slump
          head.rotation.x = 0.42 + sink * 0.43;
          arms[0]!.rotation.x = -0.62 + sink * 0.27;
          arms[1]!.rotation.x = -0.7 + sink * 0.38;
          paper.position.y = 1.14 - sink * 0.23;
          paper.rotation.z = 0.06 + sink * 0.12;
          if (dozeTransT <= 0) doze();
        } else {
          // slow breathing — a chin that rises and settles, and the
          // odd deeper dip that almost wakes him
          head.rotation.x = 0.85 + Math.sin(breathT * 1.5) * 0.025;
          head.rotation.z = 0.06 + Math.sin(breathT * 0.41) * 0.02;
          const bph = Math.floor((breathT * 1.5) / (Math.PI * 2));
          if (bph !== lastBreathPh) {
            lastBreathPh = bph;
            if (bph % 2 === 0) api.onBreath?.(g.position);
          }
        }
        return;
      }
      if (poseLocked) return;
      // glance up when someone passes close — a learned baseline habit;
      // anomalies that hold his gaze override this in their own update
      if (mode === "board") {
        const d2b = playerPos.subtract(g.getAbsolutePosition()).lengthSquared();
        if (d2b < 4.5) {
          lookT = Math.min(1, lookT + dt * 3.2);
        } else {
          lookT = Math.max(0, lookT - dt * 2.2);
        }
      }
      const d2 = playerPos.subtract(g.getAbsolutePosition()).lengthSquared();
      const near = d2 < 4.5;
      lookT += dt * (near ? 3.2 : -2.2);
      lookT = Math.max(0, Math.min(1, lookT));
      const lift = lookT * lookT;
      head.rotation.x = (mode === "board" ? -0.38 : 0.42) - lift * 0.5;
      // drift his chin toward the player's bearing, gently
      if (lift > 0.02) {
        const dx = playerPos.x - g.getAbsolutePosition().x;
        const dz = playerPos.z - g.getAbsolutePosition().z;
        const yawTo = Math.atan2(dx, dz) - g.rotation.y;
        const wrap = Math.atan2(Math.sin(yawTo), Math.cos(yawTo));
        head.rotation.y = 0.05 + wrap * lift * 0.6;
      }
      // page turn every half minute or so — both arms flick a beat
      pageT += dt;
      if (mode === "board") return;
      if (pageT > 28) {
        pageT = 0;
        pageTurnT = 0.38;
        api.onRustle?.(g.position, "a page turns");
      }
      if (pageTurnT > 0) {
        pageTurnT = Math.max(0, pageTurnT - dt);
        const turn = Math.sin((pageTurnT / 0.38) * Math.PI);
        arms[1]!.rotation.x = -0.7 - 0.17 * turn;
        paper.rotation.z = 0.055 + 0.23 * turn;
      }
    },
  };
  return api;
}

/** Newsprint surface shared with the blank-paper anomaly's reset. */
export function paintCommuterPaper(texture: DynamicTexture, blank = false): void {
  const c = texture.getContext() as unknown as CanvasRenderingContext2D;
  const { width, height } = texture.getSize();
  c.save();
  c.scale(width / 256, height / 192);
  c.fillStyle = "#d3cbbb";
  c.fillRect(0, 0, 256, 192);
  if (!blank) {
    c.fillStyle = "#3c3c34";
    c.font = "bold 29px Georgia, serif";
    c.fillText("CITY EDITION", 13, 35);
    c.fillRect(12, 43, 232, 2);
    c.font = "bold 12px Georgia, serif";
    c.fillText("LATE SERVICE UPDATE", 12, 61);
    c.fillStyle = "#8b8677";
    c.fillRect(12, 71, 101, 53);
    c.fillStyle = "#625e51";
    for (const [col, start] of [
      [12, 133],
      [91, 133],
      [170, 72],
    ]) {
      for (let y = start!; y < 179; y += 6) {
        c.fillRect(col!, y, 58 + ((y * 17 + col!) % 16), 1.5);
      }
    }
    c.fillStyle = "#18181022";
    c.fillRect(125, 4, 3, 184);
  }
  c.restore();
  texture.update();
}
