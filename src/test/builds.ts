import { BuildSlot, decodeBuild, enhancementId } from "../avro/index.ts";
import { powerSymbol } from "../avro/power.ts";
import { ruleset } from "../data/index.ts";
import { Hero } from "../models/index.ts";
import type { Power } from "../rules";

// Builds the tests check against, as links.

// A level 50 Spines/Sonic Aura Brute, with a 6-piece ATO in each of Lunge and Spine Burst, and the
// same build rebuilt in CoH Sidekick to compare numbers with.
export const SPINES_SONIC =
  "zVcOhagNBEADQndnJNBOWFUt1uE-IqgqFulWnaws9qCks5BdOHCVE5xOiTlWE6qrqinIcRwjDqaglHxAV2j5481gVZVU9r4qHonx6rZD9GjJ8AKPxZqE8SnadHOVAvbyU7eRMu9mnHWTDKpFqf9_AEgtjHkepp9fdn_2_qZM0SooniBSpgRM0QA0QEtIg9fR3CrfhLmwhnMkH38Ju1t-0k6S8R-U3q1xb5W-r_GWV3zG7HrMbMLsDZnfE7BSz-0FjLg";

// Another Spines/Sonic Aura Brute ("He Needs A Name"), more fully slotted.
export const SPINES_SONIC_FULL =
  "zVcMxi9NgGAfw_J_36ds-JWQIDqWDFKcbnRwkFM4pUye_gHCRIgiB-wI3BAlFXpzkOBwdyg2dioQiTuEGEYdDREoIIbx0kE4v7wcQB_HuB7-HaTZbZNnZ-ex0tnjxOiMdvYXDDpqCKHhs9UFcuJdeOm5kudgMPK_HtWrFaCspF9G8RELTYBLcUcHqhqxuyeqOrO7JaktW_yIXVuTClXJhoVz4Q7nwq3Lhlg5SjP7d39ncm-8lP0ieHpFyykxzKnFECS7BxMRTnnJiKNkhqZA8SgySD2ilGP2fxw_iJ_ElYs9RHG3Qy6SXj-ilQC9v0MsVPD_1fOL5Mzy38LyC53ew8txKDSvbv5WV32zFo1Y9anVDtfo2rNVxWCuHWrUwegejb2F0BaN_wuhPMNrQetwMN4O841cdv6eOv6PjC-r4ZcfPFrz8MlpeD4I_";

// A Psionic Armor/Super Strength Brute, whose Psionic Shield nests its resistances in a
// PvE-only effect.
export const PSIONIC_ARMOR =
  "aGFRlbXBlc3QgMjAwMAIGDDQeugECAA4AMMoCrAHCA6oBzALACKYB3ARo3gT0AZoTTqgBxAKkAUgAhA4AiAE8BAIAABCsAS6sASqsASysAZQBqgEcqgFGqgFkqgGABQAA";

export function heroFrom(hash: string): Hero {
  const build = decodeBuild(hash);
  if (!build) {
    throw new Error("The test build's link doesn't decode");
  }
  return new Hero(ruleset, build);
}

// A copy of the hero with other slotting.
export function withSlots(hero: Hero, slots: Array<BuildSlot>): Hero {
  return new Hero(ruleset, { ...hero.serialize(), slots });
}

export function slot(power: Power, enhancement: string): BuildSlot {
  return { power: powerSymbol(power.name), enhancement: enhancementId(enhancement), boosted: false };
}

export function powerNamed(hero: Hero, name: string): Power {
  const power = [...hero.powers, ...hero.inherents].find((each) => each.display_name === name);
  if (!power) {
    throw new Error(`The test build has no ${name}`);
  }
  return power;
}
