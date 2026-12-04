/** PBR material library for the slice. All procedural textures. */
import { Engine } from "@babylonjs/core/Engines/engine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import type { TextureSet } from "../generation/textures";

export interface MaterialSet {
  wallPanel: PBRMaterial;
  wallCourse: PBRMaterial;
  terrazzo: PBRMaterial;
  terrazzoHall: PBRMaterial;
  ceiling: PBRMaterial;
  steel: PBRMaterial;
  trofferLouver: PBRMaterial;
  servicePanel: PBRMaterial;
  firePipe: PBRMaterial;
  skirting: PBRMaterial;
  shutter: PBRMaterial;
  concrete: PBRMaterial;
  darkGlass: PBRMaterial;
  trofferLit: StandardMaterial;
  trofferDim: StandardMaterial;
  commitmentStripe: StandardMaterial;
  door: PBRMaterial;
  rubber: StandardMaterial;
  grime: StandardMaterial;
  wallWear: StandardMaterial;
  /** black fade strip for fake ambient occlusion */
  aoStrip: StandardMaterial;
  clockFace: StandardMaterial;
  clockHand: StandardMaterial;
  cabinetRed: StandardMaterial;
  sign: Map<string, StandardMaterial>;
  poster: StandardMaterial[];
  /** backlit ad lightbox faces — unlit emissive, the corridor's third glow source */
  ads: StandardMaterial[];
  terminal: StandardMaterial;
  condensation: StandardMaterial;
  anomalousRoom: StandardMaterial;
  guideStrip: PBRMaterial;
  guideIndicator: StandardMaterial;
  lightShaft: StandardMaterial;
  /** truncated-dome tactile warning pads at the airlock thresholds */
  domePad: StandardMaterial;
  /** dark terrazzo border band — shares the floor's polish so it reads as stone, not void */
  fborder: PBRMaterial;
  blinds: StandardMaterial;
  puddle: StandardMaterial;
  contactShadow: StandardMaterial;
}

export function buildMaterials(scene: Scene, tex: TextureSet): MaterialSet {
  const wallPanel = new PBRMaterial("mat.wallPanel", scene);
  wallPanel.albedoTexture = tex.wallPanel;
  wallPanel.metallicTexture = tex.wallPanelResponse;
  wallPanel.useRoughnessFromMetallicTextureGreen = true;
  // Eight wide-tile modules repeat across each wall segment; two atlas
  // columns and eight vertical courses reproduce a 2:1 subway-tile grid.
  tex.wallPanel.uScale = 8;
  tex.wallPanel.vScale = 2;
  // glazed-tile specular — the reference passage reads polished, not
  // matte; lockers/radiator/lift doors share this material and gain
  // the same enamelled sheen
  wallPanel.roughness = 1;
  wallPanel.metallic = 0.02;
  wallPanel.environmentIntensity = 0.85;
  // A thin fired glaze sits above the satin ceramic body. Keep the second
  // specular lobe restrained so long wall runs pick up soft troffer glints
  // without turning into wet-looking mirrors.
  wallPanel.clearCoat.isEnabled = true;
  wallPanel.clearCoat.intensity = 0.18;
  wallPanel.clearCoat.roughness = 0.4;
  // grout relief: the bump map shares the albedo's groove layout and
  // tiling, so seams catch the zone lights as real recesses up close
  wallPanel.bumpTexture = tex.wallPanelBump;
  tex.wallPanelBump.uScale = 8;
  tex.wallPanelBump.vScale = 2;
  tex.wallPanelResponse.uScale = 8;
  tex.wallPanelResponse.vScale = 2;

  const wallCourse = new PBRMaterial("mat.wallCourse", scene);
  wallCourse.albedoTexture = tex.wallCourse;
  wallCourse.metallicTexture = tex.wallCourseResponse;
  wallCourse.useRoughnessFromMetallicTextureGreen = true;
  wallCourse.bumpTexture = tex.wallCourseBump;
  tex.wallCourse.uScale = 1;
  tex.wallCourse.vScale = 1;
  tex.wallCourseResponse.uScale = 1;
  tex.wallCourseResponse.vScale = 1;
  tex.wallCourseBump.uScale = 1;
  tex.wallCourseBump.vScale = 1;
  wallCourse.roughness = 1;
  wallCourse.metallic = 0.02;
  // Glazed station ceramic should pick up a soft, wide fixture reflection.
  // Keep the environment contribution restrained so the fired color remains
  // dominant in the corridor's intentionally dim pools of light.
  wallCourse.environmentIntensity = 1.0;
  wallCourse.clearCoat.isEnabled = true;
  wallCourse.clearCoat.intensity = 0.16;
  wallCourse.clearCoat.roughness = 0.42;

  const terrazzo = new PBRMaterial("mat.terrazzo", scene);
  terrazzo.albedoTexture = tex.terrazzo;
  terrazzo.metallicTexture = tex.terrazzoResponse;
  terrazzo.useRoughnessFromMetallicTextureGreen = true;
  // brass divider strips every ~1m across / ~2.75m along the corridor —
  // a bay rhythm that keeps the 55m floor from reading as one slab
  tex.terrazzo.uScale = 4;
  tex.terrazzo.vScale = 20;
  // Honed terrazzo keeps broad fixture reflections without reading wet.
  terrazzo.roughness = 1;
  terrazzo.metallic = 0.05;
  terrazzo.environmentIntensity = 0.85;
  // recessed joint relief matching the baked brass-strip edges
  terrazzo.bumpTexture = tex.terrazzoBump;
  tex.terrazzoBump.uScale = 4;
  tex.terrazzoBump.vScale = 20;
  tex.terrazzoResponse.uScale = 4;
  tex.terrazzoResponse.vScale = 20;

  // The corridor's 55 m run maps to near-square 1 m floor modules.
  const terrazzoHall = new PBRMaterial("mat.terrazzo.hall", scene);
  terrazzoHall.albedoTexture = tex.terrazzoMain;
  terrazzoHall.metallicTexture = tex.terrazzoResponseMain;
  terrazzoHall.useRoughnessFromMetallicTextureGreen = true;
  // The hall mesh addresses a 4 × 4 array of distinct floor modules directly;
  // its UVs already select each cell of the atlas.
  tex.terrazzoMain.uScale = 1;
  tex.terrazzoMain.vScale = 1;
  terrazzoHall.roughness = 1;
  terrazzoHall.metallic = 0.05;
  terrazzoHall.environmentIntensity = 0.85;
  terrazzoHall.clearCoat.isEnabled = true;
  // A restrained polished sealer gives the broad stone field a soft fixture
  // sheen without turning the aggregate into a mirror or wet-looking slab.
  terrazzoHall.clearCoat.intensity = 0.22;
  terrazzoHall.clearCoat.roughness = 0.38;
  terrazzoHall.bumpTexture = tex.terrazzoBumpMain;
  tex.terrazzoBumpMain.uScale = 1;
  tex.terrazzoBumpMain.vScale = 1;
  tex.terrazzoResponseMain.uScale = 1;
  tex.terrazzoResponseMain.vScale = 1;

  // the wall-base border band: same polished-terrazzo recipe, tinted
  // down — at grazing angles it must still read as stone (mats.rubber
  // here collapsed to void)
  const fborder = new PBRMaterial("mat.fborder", scene);
  fborder.albedoTexture = tex.terrazzo;
  fborder.albedoColor = new Color3(0.2, 0.2, 0.21);
  fborder.roughness = 0.42;
  fborder.metallic = 0.03;
  fborder.environmentIntensity = 0.8;

  const skirting = new PBRMaterial("mat.skirting", scene);
  skirting.albedoColor = new Color3(0.15, 0.155, 0.16);
  skirting.roughness = 0.66;
  skirting.metallic = 0.04;
  skirting.environmentIntensity = 0.65;

  const ceiling = new PBRMaterial("mat.ceiling", scene);
  ceiling.albedoTexture = tex.ceilingTile;
  // Six square 600 mm mineral-fibre panels span the 3.9 m ceiling shell;
  // about 92 rows fill the 55 m run.
  tex.ceilingTile.uScale = 1.5;
  tex.ceilingTile.vScale = 22.9167;
  ceiling.bumpTexture = tex.ceilingBump;
  tex.ceilingBump.uScale = 1.5;
  tex.ceilingBump.vScale = 22.9167;
  ceiling.roughness = 0.9;
  ceiling.metallic = 0;
  ceiling.environmentIntensity = 0.6;

  const steel = new PBRMaterial("mat.steel", scene);
  steel.albedoTexture = tex.steel;
  steel.metallicTexture = tex.steelResponse;
  steel.useRoughnessFromMetallicTextureGreen = true;
  tex.steel.uScale = 2;
  tex.steel.vScale = 2;
  tex.steelResponse.uScale = 2;
  tex.steelResponse.vScale = 2;
  steel.roughness = 1;
  steel.metallic = 0.82;
  // A bright diffuse corridor IBL is needed for brushed metal to retain
  // shape in the dim fixture pools; the lower value made shelves, rails,
  // and cabinet pulls collapse into black cutouts.
  steel.environmentIntensity = 2.4;
  // The steel albedo/response maps carry horizontal brush grain. A low
  // anisotropic lobe stretches fixture reflections along that grain, which
  // makes broad metal faces read as rolled stainless instead of plastic.
  steel.anisotropy.isEnabled = true;
  steel.anisotropy.intensity = 0.22;
  steel.anisotropy.angle = 0;

  // Flush electrical/service covers are powder-coated steel, not bare
  // mirror-bright sheet metal. The restrained dielectric response separates
  // them from the polished frame and gives labels and fasteners contrast.
  const servicePanel = new PBRMaterial("mat.servicePanel", scene);
  servicePanel.albedoColor = new Color3(0.34, 0.355, 0.345);
  servicePanel.metallic = 0.18;
  servicePanel.roughness = 0.62;
  servicePanel.environmentIntensity = 0.55;
  servicePanel.clearCoat.isEnabled = true;
  servicePanel.clearCoat.intensity = 0.08;
  servicePanel.clearCoat.roughness = 0.42;

  const firePipe = new PBRMaterial("mat.firePipe", scene);
  firePipe.albedoColor = new Color3(0.28, 0.035, 0.028);
  firePipe.roughness = 0.62;
  firePipe.metallic = 0.38;
  firePipe.environmentIntensity = 0.7;
  firePipe.clearCoat.isEnabled = true;
  firePipe.clearCoat.intensity = 0.12;
  firePipe.clearCoat.roughness = 0.5;

  const shutter = new PBRMaterial("mat.shutter", scene);
  shutter.albedoTexture = tex.shutter;
  shutter.bumpTexture = tex.shutterBump;
  shutter.metallicTexture = tex.steelResponse;
  shutter.useRoughnessFromMetallicTextureGreen = true;
  tex.steelResponse.uScale = 2;
  tex.steelResponse.vScale = 2;
  shutter.roughness = 0.5;
  shutter.metallic = 0.7;
  shutter.environmentIntensity = 0.6;

  const concrete = new PBRMaterial("mat.concrete", scene);
  concrete.albedoTexture = tex.concrete;
  tex.concrete.uScale = 4;
  tex.concrete.vScale = 4;
  concrete.bumpTexture = tex.concreteBump;
  tex.concreteBump.uScale = 4;
  tex.concreteBump.vScale = 4;
  concrete.roughness = 0.85;
  concrete.metallic = 0;
  concrete.environmentIntensity = 0.3;

  const darkGlass = new PBRMaterial("mat.darkGlass", scene);
  // Smoked architectural glass remains a dielectric. Keep enough transmission
  // for the furnished reading room to register through the pane, while the
  // tinted surface and environment reflection still mark it as glazing.
  darkGlass.albedoColor = new Color3(0.08, 0.09, 0.1);
  // Public-facing glass has a light handling haze. A slightly broader,
  // dimmer reflection avoids pin-sharp point-light glints while preserving
  // the darker room silhouettes and corridor view through the pane.
  // Clean architectural glazing keeps a small, defined fixture reflection;
  // the separate smudge film carries the broader handling haze.
  darkGlass.roughness = 0.08;
  darkGlass.metallic = 0.02;
  darkGlass.alpha = 0.24;
  darkGlass.environmentIntensity = 0.82;

  // Troffer fixtures: emissive rectangles read as lit panels; the
  // louver-cell face keeps them from reading as flat glow slabs.
  const trofferLit = new StandardMaterial("mat.trofferLit", scene);
  trofferLit.emissiveColor = new Color3(1.0, 0.94, 0.82).scale(0.62);
  trofferLit.emissiveTexture = tex.trofferFace;
  trofferLit.disableLighting = true;

  // The recessed anti-glare grid is dark satin aluminum, distinct from the
  // bright rolled-steel fixture rim and the emitting diffuser.
  const trofferLouver = new PBRMaterial("mat.trofferLouver", scene);
  trofferLouver.albedoColor = new Color3(0.3, 0.31, 0.3);
  trofferLouver.metallic = 0.58;
  trofferLouver.roughness = 0.42;
  trofferLouver.environmentIntensity = 0.55;

  const trofferDim = new StandardMaterial("mat.trofferDim", scene);
  trofferDim.emissiveColor = new Color3(0.45, 0.44, 0.4);
  trofferDim.disableLighting = true;

  const commitmentStripe = new StandardMaterial("mat.commitStripe", scene);
  commitmentStripe.emissiveColor = new Color3(0.9, 0.62, 0.24).scale(0.9);
  commitmentStripe.diffuseColor = new Color3(0.36, 0.3, 0.2);
  commitmentStripe.disableLighting = false;

  const door = new PBRMaterial("mat.door", scene);
  door.albedoTexture = tex.steel;
  door.metallicTexture = tex.steelResponse;
  door.useRoughnessFromMetallicTextureGreen = true;
  tex.steelResponse.uScale = 2;
  tex.steelResponse.vScale = 2;
  door.roughness = 0.42;
  door.metallic = 0.85;
  door.environmentIntensity = 1.0;

  const rubber = new StandardMaterial("mat.rubber", scene);
  rubber.diffuseColor = new Color3(0.03, 0.03, 0.035);
  rubber.specularColor = new Color3(0.02, 0.02, 0.02);

  // The corridor's tactile line is pigmented high-visibility flooring. Give
  // it a rough physical response so it catches the ceiling luminaires without
  // looking like an illuminated strip.
  const guideStrip = new PBRMaterial("mat.guideStrip", scene);
  guideStrip.albedoTexture = tex.guideStrip;
  guideStrip.roughness = 0.88;
  guideStrip.metallic = 0;
  guideStrip.environmentIntensity = 0.22;
  tex.guideStrip.uScale = 1;
  tex.guideStrip.vScale = 1;

  // Small equipment status and warning marks use the same stripe artwork,
  // with a restrained emission that remains useful at reading distance.
  const guideIndicator = new StandardMaterial("mat.guideIndicator", scene);
  guideIndicator.diffuseTexture = tex.guideStrip;
  guideIndicator.emissiveColor = new Color3(0.16, 0.135, 0.075);
  guideIndicator.specularColor = new Color3(0.035, 0.032, 0.024);
  guideIndicator.specularPower = 48;

  // tactile warning pad — amber truncated-dome field, unlit texture so
  // the dots keep their painted highlight under any zone lighting
  const domePad = new StandardMaterial("mat.domePad", scene);
  domePad.diffuseTexture = tex.domePad;
  domePad.emissiveTexture = tex.domePad;
  domePad.emissiveColor = new Color3(0.42, 0.4, 0.34);
  domePad.specularColor = new Color3(0.02, 0.02, 0.02);

  // venetian blinds behind the gallery glass — alpha slats, unlit so
  // they read pale against the dark interior
  tex.blinds.hasAlpha = true;
  const blinds = new StandardMaterial("mat.blinds", scene);
  blinds.diffuseTexture = tex.blinds;
  blinds.opacityTexture = tex.blinds;
  blinds.emissiveColor = new Color3(0.55, 0.53, 0.46);
  blinds.specularColor = Color3.Black();

  // floor damp patch — dark radial wash with a sheen, nearly flat
  tex.puddle.hasAlpha = true;
  const puddle = new StandardMaterial("mat.puddle", scene);
  puddle.zOffset = -2;
  puddle.diffuseTexture = tex.puddle;
  puddle.opacityTexture = tex.puddle;
  puddle.specularColor = new Color3(0.5, 0.5, 0.5);
  puddle.specularPower = 48;

  const contactShadow = new StandardMaterial("mat.contactShadow", scene);
  contactShadow.diffuseTexture = tex.contactShadow;
  contactShadow.opacityTexture = tex.contactShadow;
  contactShadow.useAlphaFromDiffuseTexture = true;
  contactShadow.diffuseColor = Color3.Black();
  contactShadow.specularColor = Color3.Black();
  contactShadow.disableLighting = true;
  contactShadow.backFaceCulling = false;
  contactShadow.alphaMode = Engine.ALPHA_COMBINE;
  contactShadow.zOffset = -2;

  // fake volumetric shaft under each troffer — additive, unlit
  const lightShaft = new StandardMaterial("mat.lightShaft", scene);
  lightShaft.diffuseTexture = tex.lightShaft;
  lightShaft.emissiveTexture = tex.lightShaft;
  lightShaft.opacityTexture = tex.lightShaft;
  lightShaft.disableLighting = true;
  lightShaft.backFaceCulling = false;
  lightShaft.alphaMode = Engine.ALPHA_ADD;

  // damp staining / wall wear — translucent dark wash decal
  const grime = new StandardMaterial("mat.grime", scene);
  grime.zOffset = -2;
  grime.diffuseColor = new Color3(0.05, 0.045, 0.04);
  grime.specularColor = new Color3(0, 0, 0);
  grime.emissiveColor = new Color3(0.05, 0.045, 0.04);
  grime.alpha = 0.3;

  const wallWear = new StandardMaterial("mat.wallWear", scene);
  wallWear.diffuseTexture = tex.wallWear;
  wallWear.opacityTexture = tex.wallWear;
  wallWear.useAlphaFromDiffuseTexture = true;
  wallWear.specularColor = Color3.Black();
  wallWear.zOffset = -2;
  wallWear.backFaceCulling = false;

  const aoStrip = new StandardMaterial("mat.aoStrip", scene);
  aoStrip.zOffset = -2;
  aoStrip.diffuseTexture = tex.fadeStrip;
  aoStrip.useAlphaFromDiffuseTexture = true;
  aoStrip.disableLighting = true;
  aoStrip.diffuseColor = new Color3(0, 0, 0);
  aoStrip.alphaMode = 2;
  aoStrip.backFaceCulling = false;

  const clockFace = new StandardMaterial("mat.clockFace", scene);
  clockFace.diffuseTexture = tex.clockFace;
  clockFace.emissiveColor = new Color3(0.18, 0.18, 0.17);
  clockFace.zOffset = -2;

  const clockHand = new StandardMaterial("mat.clockHand", scene);
  clockHand.diffuseColor = new Color3(0.16, 0.17, 0.19);
  clockHand.specularColor = new Color3(0.05, 0.05, 0.05);

  const cabinetRed = new StandardMaterial("mat.cabinetRed", scene);
  cabinetRed.diffuseColor = new Color3(0.42, 0.13, 0.13);
  cabinetRed.specularColor = new Color3(0.2, 0.2, 0.2);

  const sign = new Map<string, StandardMaterial>();
  for (const [id, t] of tex.signs) {
    const m = new StandardMaterial(`mat.${id}`, scene);
    m.diffuseTexture = t;
    m.emissiveColor = new Color3(0.45, 0.45, 0.45);
    m.specularColor = new Color3(0.02, 0.02, 0.02);
    // flat overlay — pull depth a notch so near-flush planes never fight
    m.zOffset = -2;
    sign.set(id, m);
  }

  const poster = tex.posters.map((t, i) => {
    const m = new StandardMaterial(`mat.poster.${i}`, scene);
    m.diffuseTexture = t;
    m.emissiveTexture = t;
    m.emissiveColor = new Color3(0.3, 0.3, 0.3);
    m.specularColor = new Color3(0.03, 0.03, 0.03);
    m.zOffset = -2;
    return m;
  });

  // Lightbox faces: the only fixture besides troffers that emits its own
  // light. disableLighting + 0.62 emissive scale (the blowout rule) keeps
  // the ad art legible instead of a white slab.
  const ads = tex.ads.map((t, i) => {
    const m = new StandardMaterial(`mat.ads.${i}`, scene);
    m.diffuseTexture = t;
    m.emissiveTexture = t;
    m.emissiveColor = new Color3(0.55, 0.55, 0.55);
    m.specularColor = new Color3(0.02, 0.02, 0.02);
    m.zOffset = -2;
    return m;
  });

  const terminal = new StandardMaterial("mat.terminal", scene);
  terminal.diffuseTexture = tex.terminal;
  terminal.emissiveTexture = tex.terminal;
  terminal.emissiveColor = new Color3(0.9, 0.9, 0.9);
  terminal.disableLighting = true;
  terminal.zOffset = -2;

  const condensation = new StandardMaterial("mat.condensation", scene);
  condensation.zOffset = -2;
  condensation.diffuseTexture = tex.condensation;
  condensation.useAlphaFromDiffuseTexture = true;
  condensation.diffuseColor = new Color3(0.9, 0.93, 0.95);
  // Condensation only softens reflections from the fixtures; it must not
  // read as a luminous decal floating in front of the pane.
  condensation.specularColor = new Color3(0.08, 0.09, 0.1);
  condensation.specularPower = 48;
  // A small scattering lift keeps the accessibility cue legible in the
  // unlit glass bay without making individual droplets appear self-lit.
  condensation.emissiveTexture = tex.condensation;
  condensation.emissiveColor = new Color3(0.015, 0.018, 0.02);
  // The glass cue is a zero-thickness film; keep it visible from either side
  // if the player enters the gallery and views the pane from within.
  condensation.backFaceCulling = false;
  // Preserve the subtle glass-film tint in the gallery's low light; the
  // low-alpha texture remains matte and does not add a specular glow.
  condensation.disableLighting = true;

  // The room beyond doorway.extra — a just-off shade of the wall language.
  const anomalousRoom = new StandardMaterial("mat.anomalousRoom", scene);
  anomalousRoom.diffuseColor = new Color3(0.35, 0.3, 0.24);
  anomalousRoom.emissiveColor = new Color3(0.16, 0.13, 0.09);

  return {
    wallPanel,
    wallCourse,
    terrazzo,
    terrazzoHall,
    fborder,
    ceiling,
    steel,
    trofferLouver,
    servicePanel,
    firePipe,
    skirting,
    shutter,
    concrete,
    darkGlass,
    trofferLit,
    trofferDim,
    commitmentStripe,
    door,
    rubber,
    grime,
    wallWear,
    aoStrip,
    clockFace,
    clockHand,
    cabinetRed,
    sign,
    poster,
    ads,
    terminal,
    condensation,
    anomalousRoom,
    guideStrip,
    guideIndicator,
    lightShaft,
    domePad,
    blinds,
    puddle,
    contactShadow,
  };
}
