// Writes src/data/autobuild.ts: what "Make a basic build" builds from (see BuildStats in
// src/models/autobuild.ts), counted from a folder of Mids Reborn builds (.mbd files).
//
//   npx tsx scripts/autobuild.ts <folder of .mbd files>
import * as fs from "fs";

import { enhancementId } from "../src/avro/index.ts";
import { ruleset } from "../src/data/index.ts";
import { BuildStats, Metrics, canonicalPiece, metrics, norms } from "../src/models/autobuild.ts";
import { Hero } from "../src/models/index.ts";
import { EpicPowerSet, PoolPowerSet, kindOf } from "../src/rules";
import { readMidsBuild } from "../src/test/mids.ts";

const folder = process.argv[2];
if (!folder) {
  console.error("Usage: npx tsx scripts/autobuild.ts <folder of .mbd files>");
  process.exit(1);
}

// Slottings kept of each size, per power and per kind of power: the builder tries a power's
// most popular few, and falls back to its kind's..
const PER_POWER = 8;
const PER_KIND = 10;

const stats: BuildStats = {
  builds: {},
  sets: {},
  setsWith: {},
  pairs: {},
  picks: {},
  slotCounts: {},
  recipes: {},
  variants: {},
  norms: {},
};
const bump = (record: Record<string, number>, key: string) => (record[key] = (record[key] ?? 0) + 1);
const levelSums: Record<string, number> = {};
const recipeCounts = new Map<string, Map<string, number>>();
const variantCounts = new Map<string, Map<string, number>>();
const count = (counts: Map<string, Map<string, number>>, key: string, value: string) => {
  const inner = counts.get(key) ?? new Map<string, number>();
  counts.set(key, inner);
  inner.set(value, (inner.get(value) ?? 0) + 1);
};
const byArchetype = new Map<string, Array<Metrics>>();

let builds = 0;
for (const file of fs.readdirSync(folder).filter((name) => name.endsWith(".mbd"))) {
  const build = readMidsBuild(`${folder}/${file}`);
  if (!build) {
    continue;
  }
  const hero = new Hero(ruleset, build);
  const at = hero.archetype?.name;
  if (!at || !hero.primary || !hero.secondary) {
    continue;
  }
  builds++;
  bump(stats.builds, at);
  const core = [hero.primary, hero.secondary];
  for (const set of core) {
    bump(stats.builds, `${at}|${set.name}`);
  }
  const extra = hero.powersets.filter((set) => set instanceof PoolPowerSet || set instanceof EpicPowerSet);
  for (const set of extra) {
    bump(stats.sets, `${at}|${set.name}`);
    bump(stats.sets, set.name);
    for (const each of core) {
      bump(stats.setsWith, `${at}|${each.name}|${set.name}`);
    }
    for (const other of extra) {
      if (other !== set) {
        bump(stats.pairs, `${at}|${set.name}|${other.name}`);
      }
    }
  }
  hero.picks.forEach((power, i) => {
    if (power) {
      const key = `${at}|${power.full_name}`;
      stats.picks[key] = [(stats.picks[key]?.[0] ?? 0) + 1, 0];
      levelSums[key] = (levelSums[key] ?? 0) + ruleset.power_levels[i];
      stats.picks[power.full_name] = [(stats.picks[power.full_name]?.[0] ?? 0) + 1, 0];
    }
  });
  // Inherents count unslotted too: most builds leave Brawl and Sprint empty.
  for (const power of [...hero.powers, ...hero.inherents]) {
    const slots = hero.slotsFor(power).filter((slot) => slot.enhancement);
    const pieces = slots.map((slot) => canonicalPiece(ruleset, slot.enhancement!.name)).sort();
    for (const key of [power.full_name, `kind:${kindOf(power)}`]) {
      const counts = (stats.slotCounts[key] ??= []);
      counts[pieces.length] = (counts[pieces.length] ?? 0) + 1;
      if (pieces.length) {
        count(recipeCounts, key, pieces.join());
      }
    }
    for (const slot of slots) {
      const name = slot.enhancement!.name;
      count(variantCounts, canonicalPiece(ruleset, name), `${name}|${slot.boosted}`);
    }
  }
  if (!hero.picks.includes(null)) {
    byArchetype.set(at, [...(byArchetype.get(at) ?? []), metrics(hero)]);
  }
}

for (const [key, sum] of Object.entries(levelSums)) {
  stats.picks[key][1] = Math.round((10 * sum) / stats.picks[key][0]) / 10;
}
for (const counts of Object.values(stats.slotCounts)) {
  for (let n = 0; n < counts.length; n++) {
    counts[n] ??= 0;
  }
}
for (const [key, recipes] of [...recipeCounts].sort(([a], [b]) => a.localeCompare(b))) {
  const bySize = new Map<number, Array<[number, Array<number>]>>();
  for (const [recipe, n] of [...recipes].sort((a, b) => b[1] - a[1])) {
    const pieces = recipe.split(",");
    const kept = bySize.get(pieces.length) ?? [];
    bySize.set(pieces.length, kept);
    if (kept.length < (key.startsWith("kind:") ? PER_KIND : PER_POWER)) {
      kept.push([n, pieces.map(enhancementId)]);
    }
  }
  stats.recipes[key] = [...bySize.values()].flat();
}
for (const [piece, variants] of variantCounts) {
  const [name, boosted] = [...variants].sort((a, b) => b[1] - a[1])[0][0].split("|");
  stats.variants[enhancementId(piece)] = [enhancementId(name), boosted === "true"];
}
for (const [at, all] of byArchetype) {
  stats.norms[at] = Object.fromEntries(
    Object.entries(norms(all)).map(([key, [mean, sd]]) => [
      key,
      [Number(mean.toPrecision(4)), Number(sd.toPrecision(4))],
    ]),
  );
}

const out = "src/data/autobuild.ts";
fs.writeFileSync(
  out,
  `// Generated by scripts/autobuild.ts from ${builds} Mids builds: what "Make a basic build" builds from.
import type { BuildStats } from "../models/autobuild.ts";

export const buildStats: BuildStats = ${JSON.stringify(stats)};
`,
);
console.log(`Wrote ${out} from ${builds} builds: ${(fs.statSync(out).size / 1024).toFixed(0)} KB.`);
