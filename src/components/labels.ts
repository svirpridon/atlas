// Short labels for set pieces, built from the piece's name in the game data:
// "Accuracy/Damage/Endurance" -> "acc/dam/end", "Chance for Smashing Damage" -> "%smash dam".

const phrases: Record<string, string> = {
  Accuracy: "acc",
  Damage: "dam",
  Endurance: "end",
  "Endurance Reduction": "end",
  "Endurance Modification": "endmod",
  Recharge: "rech",
  Rech: "rech",
  Range: "range",
  Hold: "hold",
  "Hold Duration": "hold",
  Stun: "stun",
  "Stun Duration": "stun",
  Disorient: "stun",
  Sleep: "sleep",
  "Sleep Duration": "sleep",
  Immob: "immob",
  Immobilize: "immob",
  "Immobilize Duration": "immob",
  "Immobilization Duration": "immob",
  Confuse: "conf",
  "Confuse Duration": "conf",
  "Confusion Duration": "conf",
  Fear: "fear",
  "Fear Duration": "fear",
  "Control Duration": "mez",
  Slow: "slow",
  Knockback: "kb",
  "Knockback to Knockdown": "kb→kd",
  "Knockback Protection": "kb prot",
  "Taunt/Placate": "taunt",
  "Healing/Absorb": "heal",
  Defense: "def",
  "Defense Debuff": "-def",
  Resistance: "res",
  "To Hit Buff": "tohit",
  "To Hit Debuff": "-tohit",
  Interrupt: "intr",
  Jump: "jump",
  "Jumping Speed": "jump",
  Fly: "fly",
  "Flying Speed": "fly",
  Run: "run",
  "Running Speed": "run",
  "Increased Global Recharge Speed": "+rech",
  "Increased Run Speed": "+run",
  "Increased Perception": "+perc",
  "Run Speed, Jump, Flight Speed, Range": "travel",
  // Special enhancements' short names: "(Acc/Def Debuff/ToHit Debuff)", "(End Mod/Acc)".
  Acc: "acc",
  Dam: "dam",
  End: "end",
  Mez: "mez",
  Res: "res",
  Def: "def",
  ToHit: "tohit",
  "Def Debuff": "-def",
  "ToHit Debuff": "-tohit",
  "End Mod": "endmod",
  Threat: "taunt",
  "Heal/Absorb": "heal",
  "Fly/Jump/Run": "travel",
};

const words: Record<string, string> = {
  Accuracy: "acc",
  Damage: "dam",
  Endurance: "end",
  Recharge: "rech",
  Resistance: "res",
  Defense: "def",
  Smashing: "smash",
  Negative: "neg",
  Psionic: "psi",
  Immobilize: "immob",
  Knockback: "kb",
  Knockdown: "kd",
  Regeneration: "regen",
  Recovery: "recov",
  Discount: "disc",
};

// Words are split at spaces and at the "/" inside a proc's name ("+Regen/+End Discount"),
// and a sign stays in front of the abbreviation: "+Damage" -> "+dam".
function abbreviateWords(text: string): string {
  return text
    .replace(/Negative Energy/g, "Negative")
    .replace(/([+-]?)([^ /]+)/g, (_, sign, word) => sign + (words[word] ?? word.toLowerCase()));
}

function abbreviatePart(part: string): string {
  if (part in phrases) {
    return phrases[part];
  }
  const chance = part.match(/^Chance (?:for|to) (.*)$/);
  if (chance) {
    return `%${abbreviateWords(chance[1])}`;
  }
  return abbreviateWords(part);
}

export function pieceLabel(pieceName: string): string {
  // These pairs are one aspect, so keep them together before splitting on "/".
  const parts = pieceName
    .replace("Taunt/Placate", "Taunt§Placate")
    .replace("Healing/Absorb", "Healing§Absorb")
    .replace("Heal/Absorb", "Heal§Absorb")
    .replace("Fly/Jump/Run", "Fly§Jump§Run")
    .split("/")
    .map((part) => part.replace(/§/g, "/"));
  // A proc's own name can contain "/" ("Chance for +Regen/+End Discount"): rejoin the
  // "+"/"-" parts that follow it.
  for (let i = parts.length - 1; i > 0; i--) {
    if (/^[+-]/.test(parts[i]) && parts[i - 1].startsWith("Chance ")) {
      parts.splice(i - 1, 2, `${parts[i - 1]}/${parts[i]}`);
    }
  }
  return parts.map(abbreviatePart).join("/");
}

// An enhancement set's name, shortened where room is tight: "Superior Brute's Fury" ->
// "S. Brute's Fury".
export function setName(name: string): string {
  return name.replace(/^Superior /, "S. ");
}

// A power's stats and enhancement types, shortened the way players write them:
// "Resistance (S/L/T)" -> "Res (S/L/T)", "Endurance reduction" -> "EndRdx",
// "Knockback protection" -> "KB prot". Phrases first, then single words.
const statWords: Array<[RegExp, string]> = [
  [/\bendurance reduction\b/i, "EndRdx"],
  [/\bendurance modification\b/i, "EndMod"],
  [/\bhit chance\b/i, "Hit"],
  [/\bto hit\b/i, "ToHit"],
  [/\bknockback\b/i, "KB"],
  [/\bresistance\b/gi, "Res"],
  [/\bdefense\b/gi, "Def"],
  [/\bdamage\b/gi, "Dmg"],
  [/\baccuracy\b/gi, "Acc"],
  [/\brecharge\b/gi, "Rech"],
  [/\bendurance\b/gi, "End"],
  [/\bregeneration\b/gi, "Regen"],
  [/\brecovery\b/gi, "Recov"],
  [/\bimmobilize\b/gi, "Immob"],
  [/\bprotection\b/gi, "Prot"],
  [/\bhealing\b/gi, "Heal"],
  [/\bactivation\b/gi, "Cast"],
];

export function statLabel(label: string): string {
  return statWords.reduce(
    (text, [pattern, word]) =>
      // Keep the case of the word's first letter: "Mez resistance" -> "Mez res".
      text.replace(pattern, (match) => (match[0] === match[0].toLowerCase() ? word.toLowerCase() : word)),
    label,
  );
}

// When the game data was exported, from the ruleset's revision: "homecoming-20261207" ->
// "December 7, 2026" (or the revision as it is, if it has no date).
export function dataDate(revision: string): string {
  const [, year, month, day] = revision.match(/(\d{4})(\d{2})(\d{2})$/) ?? [];
  if (!year) {
    return revision;
  }
  return new Date(Date.UTC(+year, +month - 1, +day)).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}
