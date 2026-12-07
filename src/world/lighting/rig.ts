/**
 * Inspection spot — the single shadow-capable light that rides with the
 * player on Medium+ tiers (the "inspection lamp" feel). Shadow budget is
 * enforced by quality tier: off on Low, on above.
 */
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TierSpec } from "../../engine/quality";

export interface InspectionRig {
  spot: SpotLight;
  shadow: ShadowGenerator | null;
  update(): void;
  setTier(tier: TierSpec): void;
}

/**
 * Babylon binds the first four eligible lights to a StandardMaterial by
 * default. This station has many local fixtures, so scene insertion order
 * otherwise leaves distant early corridor lights bound on every mesh and
 * drops nearby room or bay lights. Keep global fill and the moving inspection
 * lamp first, then bind the nearest local sources for each mesh. This changes
 * no light count or shader budget and runs only when the world gains a light.
 */
export function prioritizeLocalLights(scene: Scene): void {
  let sortPending = true;
  scene.onNewLightAddedObservable.add(() => {
    sortPending = true;
  });
  scene.onBeforeRenderObservable.add(() => {
    if (!sortPending) return;
    sortPending = false;
    const ranked = new Map(
      scene.lights.map((light) => {
        const rank =
          light instanceof HemisphericLight || light instanceof DirectionalLight
            ? 0
            : light.name === "light.inspection"
              ? 1
              : 2;
        return [light, { rank, position: light.getAbsolutePosition() }] as const;
      }),
    );
    for (const mesh of scene.meshes) {
      const sources = mesh.lightSources;
      if (sources.length < 2) continue;
      mesh.computeWorldMatrix();
      const center = mesh.getBoundingInfo().boundingSphere.centerWorld;
      sources.sort((a, b) => {
        const aLight = ranked.get(a);
        const bLight = ranked.get(b);
        if (!aLight || !bLight) return 0;
        if (aLight.rank !== bLight.rank) return aLight.rank - bLight.rank;
        if (aLight.rank < 2) return 0;
        return (
          Vector3.DistanceSquared(center, aLight.position) - Vector3.DistanceSquared(center, bLight.position)
        );
      });
    }
  });
}

export function buildInspectionRig(scene: Scene, camera: FreeCamera, tier: TierSpec): InspectionRig {
  const spot = new SpotLight(
    "light.inspection",
    camera.position.clone(),
    camera.getForwardRay().direction.clone(),
    Math.PI / 3.2,
    4,
    scene,
  );
  spot.diffuse.set(0.9, 0.88, 0.82);
  // This is a weak inspection fill riding beside the camera, not a bare
  // flashlight bulb. Keep its diffuse contribution for dark trim detail but
  // suppress the hard moving specular dot on nearby glass and enamel.
  spot.specular = new Color3(0.18, 0.17, 0.15);
  // Retain a weak inspection pool for readability without projecting a
  // clipped flashlight-like spot when the camera turns toward a nearby wall.
  spot.intensity = 0.28;
  spot.range = 10;
  spot.falloffType = SpotLight.FALLOFF_PHYSICAL;

  const shadow: ShadowGenerator | null = null;
  // The camera-follow lamp is too close to moving figures to cast believable
  // corridor-scale shadows; its perspective shadow map stretches them into
  // hard black bands. Keep the dynamic shadow budget for nearby solid props.
  // Large wall runs are lit by the fixed corridor fixtures instead.
  const PROP_PREFIXES = [
    "bench.",
    "bin",
    "prop.vend.",
    "prop.fountain.",
    "junction.machine",
    "sign.totem.",
    "dress.caution.",
  ];
  const isCaster = (n: string) => PROP_PREFIXES.some((p) => n.startsWith(p));
  const addCaster = (m: AbstractMesh): void => {
    const g = rig.shadow;
    if (!g) return;
    if (m.isVisible && m.isEnabled() && isCaster(m.name)) g.addShadowCaster(m, false);
  };
  const fillCasters = (): void => {
    for (const m of scene.meshes) addCaster(m);
  };
  // anomaly figures spawn after the map exists — new parts self-register
  scene.onNewMeshAddedObservable.add((m) => addCaster(m));
  const cameraForward = Vector3.Forward(scene.useRightHandedSystem);
  const rig: InspectionRig = {
    spot,
    shadow,
    update() {
      spot.position.copyFrom(camera.position);
      camera.getDirectionToRef(cameraForward, spot.direction);
    },
    setTier(t: TierSpec) {
      if (t.shadowMapSize > 0 && !rig.shadow) {
        rig.shadow = new ShadowGenerator(t.shadowMapSize, spot);
        // Babylon treats an unset render list as all eligible scene meshes.
        // Start empty so only the explicitly registered prop casters below
        // contribute to the camera-follow light's shadow map.
        const map = rig.shadow.getShadowMap();
        if (map) map.renderList = [];
        rig.shadow.bias = 0.0004;
        rig.shadow.darkness = 0.14;
        rig.shadow.useContactHardeningShadow = true;
        rig.shadow.contactHardeningLightSizeUVRatio = 0.035;
        rig.shadow.filteringQuality = ShadowGenerator.QUALITY_HIGH;
        fillCasters();
      } else if (t.shadowMapSize === 0 && rig.shadow) {
        rig.shadow.dispose();
        rig.shadow = null;
      } else if (
        rig.shadow &&
        rig.shadow.getShadowMap() &&
        rig.shadow.getShadowMap()!.getSize().width !== t.shadowMapSize
      ) {
        rig.shadow.dispose();
        rig.shadow = new ShadowGenerator(t.shadowMapSize, spot);
        const map = rig.shadow.getShadowMap();
        if (map) map.renderList = [];
        rig.shadow.bias = 0.0004;
        rig.shadow.darkness = 0.14;
        rig.shadow.useContactHardeningShadow = true;
        rig.shadow.contactHardeningLightSizeUVRatio = 0.035;
        rig.shadow.filteringQuality = ShadowGenerator.QUALITY_HIGH;
        fillCasters();
      }
      spot.setEnabled(t.shadowMapSize > 0);
    },
  };
  rig.setTier(tier);
  return rig;
}
