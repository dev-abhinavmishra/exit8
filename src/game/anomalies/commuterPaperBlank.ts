/**
 * commuter.paper.blank — his folded paper still reads like a paper
 * at two metres, but the sheet is blank: no headline bar, no columns.
 * Subtle.
 */
import type { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { paintCommuterPaper } from "../../world/generation/commuter";
import type { AnomalyDef, AnomalyInstance } from "./types";

export const commuterPaperBlank: AnomalyDef = {
  id: "commuter.paper.blank",
  displayName: "Blank Paper",
  chapter: 2,
  category: "character",
  detectability: "subtle",
  weight: 0.9,
  progressionRange: [20, 100],
  requires: ["commuter.paper"],
  excludes: ["commuter.gone.paper"],
  testSeed: "test.commuter.paper.blank",
  dangerous: false,
  activate(ctx): AnomalyInstance {
    const paper = ctx.world.registry.mesh("commuter.paper");
    const tex = (paper?.material as StandardMaterial | undefined)?.diffuseTexture as
      DynamicTexture | undefined;
    if (!tex) return { update() {}, cleanup() {} };
    paintCommuterPaper(tex, true);
    return {
      update() {},
      cleanup() {
        paintCommuterPaper(tex);
      },
    };
  },
};
