import * as ohm from "ohm-js";

import { Power } from "./powers.ts";
import { Hero } from "../models";

export const requires = ohm.grammar(String.raw`
  Requires {
    Exp
      = Addition

    Addition
      = Addition "+" Boolean  -- plus
      | Boolean

    Boolean
      = Boolean "&&" Negation  -- and
      | Boolean "||" Negation  -- or
      | Negation

    Negation
      = "!" Compare  -- boolean
      | Compare

    Compare
      = Compare ">=" Primary  -- ge
      | Compare "<=" Primary  -- le
      | Compare ">" Primary  -- gt
      | Compare "==" Primary  -- eq
      | Compare "eq" string  -- streq
      | Primary

    Primary
      = "(" Exp ")" -- parens
      | Call
      | CharRef
      | SlottedRef
      | AttrRef
      | HeroRef
      | ClassRef
      | number

    Call  (a function call)
      = identifier "(" identifier ")"

    AttrRef  (a power or powerset path)
      = AttrRef "." identifier  -- attr
      | identifier

    HeroRef
      = "$" identifier

    ClassRef
      = "@Class_" identifier

    CharRef  (a character attribute, e.g. char>accesslevel)
      = "char>" identifier

    SlottedRef  (how many of an enhancement the character has slotted)
      = "BoostsSlotted>" identifier

    identifier = letter (alnum | "_" | "?")*
    number = digit+
    string = "'" (~"'" any)* "'"
  }
`);

export function isAvailableForHero(hero: Hero) {
  return isAvailableFor(hero.archetype?.name || "", hero.tags, hero.powers);
}

// Tags name powersets and powers by their game names ("Brute_Defense.Shield_Defense"), which
// requirements match ignoring case.
export function isAvailableFor(archetype: string, tags: Array<string>, powers: Array<Power>) {
  const owned = new Set(tags.map((tag) => tag.toLowerCase()));
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const semantics = requires.createSemantics();
  semantics.addOperation("evaluate", {
    Addition_plus: (left, _, right) => left.evaluate() + right.evaluate(),
    Boolean_and: (left, _, right) => left.evaluate() && right.evaluate(),
    Boolean_or: (left, _, right) => left.evaluate() || right.evaluate(),
    Negation_boolean: (_, exp) => !exp.evaluate(),
    Compare_ge: (left, _, right) => left.evaluate() >= right.evaluate(),
    Compare_le: (left, _, right) => left.evaluate() <= right.evaluate(),
    Compare_streq: (left, _, right) => left.evaluate() === right.evaluate(),
    Compare_gt: (left, _, right) => left.evaluate() > right.evaluate(),
    Compare_eq: (left, _, right) => left.evaluate() === right.evaluate(),
    Primary_parens: (_left, exp, _right) => exp.evaluate(),
    Call(name, _left, arg, _right) {
      const func: string = name.evaluate();

      if (func === "ownPowerNum?") {
        return powers.filter((power: Power) => power.pool === arg.evaluate()).length;
      } else if (func === "Owned?") {
        // Owned is for badges, we just assume it is true
        return true;
      } else {
        console.warn(`Call of '${this.sourceString}' not implemented!`);
        return false;
      }
    },
    AttrRef_attr(_attrref, _dot, _ident) {
      return owned.has(this.sourceString.toLowerCase());
    },
    HeroRef: (_dollar, exp) => {
      const attr: string = exp.evaluate();

      if (attr === "archetype") {
        return archetype;
      } else {
        console.warn(`Variable of '${exp}' not implemented!`);
        return "";
      }
    },
    ClassRef(_class, exp) {
      return exp.evaluate().toLowerCase();
    },
    // A player's access level is 0 (staff have more).
    CharRef: (_char, _attr) => 0,
    SlottedRef: (_slotted, _name) => 0,
    string(_open, _text, _close) {
      return this.sourceString.slice(1, -1);
    },
    identifier(_, _exp) {
      return this.sourceString;
    },
    number(_) {
      return parseInt(this.sourceString);
    },
  });
  /* eslint-enable @typescript-eslint/no-unused-vars */

  return (power: Power): boolean => {
    if (power.requires) {
      const matchResult = requires.match(power.requires);
      if (matchResult.succeeded()) {
        return semantics(matchResult).evaluate();
      } else {
        return false;
      }
    } else {
      // No requirements, can be used
      return true;
    }
  };
}

// A requirement in words, for explaining why a power can't be taken: game names become
// display names ("Brute_Defense.Shield_Defense" -> "Shield Defense"), "!" "not", and so on.
export function describeRequires(expression: string, names: Map<string, string>): string {
  const name = (ref: string) => names.get(ref.toLowerCase()) ?? ref.split(".").at(-1)!.replace(/_/g, " ");
  // The common case, sets that exclude others: "!(A || B)" -> "Can't be taken with A or B".
  const excluded = expression.match(/^!\s*\(?\s*([A-Za-z_.]+(?:\s*\|\|\s*[A-Za-z_.]+)*)\s*\)?$/);
  if (excluded) {
    return `Can't be taken with ${excluded[1]
      .split(/\s*\|\|\s*/)
      .map(name)
      .join(" or ")}`;
  }
  const words = expression
    .replace(/char>accesslevel >= 0/g, "")
    .replace(/\$archetype == @Class_(\w+)/g, (_, at: string) => `a ${at.replace(/_/g, " ")}`)
    .replace(
      /ownPowerNum\?\(Epic\) > (\d+)/g,
      (_, n: string) => `${Number(n) + 1} other epic power${n === "0" ? "" : "s"}`,
    )
    .replace(/Owned\?\(\w+\)/g, "a patron arc")
    .replace(/[A-Za-z_]+(\.[A-Za-z_?]+)+/g, name)
    .replace(/&&/g, "and")
    .replace(/\|\|/g, "or")
    .replace(/!\s*/g, "not ")
    .replace(/\(\s*\)\s*(and )?/g, "")
    .trim();
  return `Needs ${words}`;
}

// What a character must have for an enhancement to be slotted (its slot_requires): unique
// pieces not already slotted, archetype origin pieces on their archetype, superior ones at 50.
export interface SlotContext {
  archetype: string;
  level: number;
  // How many of an enhancement (by lowercase name) are slotted elsewhere.
  slotted: (name: string) => number;
}

// Why an enhancement can't be slotted, one per requirement it misses.
export type SlotFailure =
  | { kind: "unique"; pieces: Array<string> }
  | { kind: "archetype"; archetypes: Array<string> }
  | { kind: "level"; level: number }
  | { kind: "other"; expression: string };

let slotContext: SlotContext = { archetype: "", level: 50, slotted: () => 0 };
const slotSemantics = requires.createSemantics();
/* eslint-disable @typescript-eslint/no-unused-vars */
slotSemantics.addOperation("evaluate", {
  Boolean_and: (left, _, right) => left.evaluate() && right.evaluate(),
  Boolean_or: (left, _, right) => left.evaluate() || right.evaluate(),
  Negation_boolean: (_, exp) => !exp.evaluate(),
  Compare_ge: (left, _, right) => left.evaluate() >= right.evaluate(),
  Compare_le: (left, _, right) => left.evaluate() <= right.evaluate(),
  Compare_gt: (left, _, right) => left.evaluate() > right.evaluate(),
  Compare_eq: (left, _, right) => left.evaluate() === right.evaluate(),
  Compare_streq: (left, _, right) => String(left.evaluate()).toLowerCase() === right.evaluate().toLowerCase(),
  Primary_parens: (_left, exp, _right) => exp.evaluate(),
  CharRef(_char, attr) {
    const name = attr.sourceString.toLowerCase();
    return name === "arch" ? `class_${slotContext.archetype}` : name === "level" ? slotContext.level : 0;
  },
  SlottedRef: (_slotted, name) => slotContext.slotted(name.sourceString.toLowerCase()),
  string(_open, _text, _close) {
    return this.sourceString.slice(1, -1);
  },
  number(_) {
    return parseInt(this.sourceString);
  },
});
/* eslint-enable @typescript-eslint/no-unused-vars */

// The parts of "(A) && (B) && (C)" outside any parentheses.
function conjuncts(expression: string): Array<string> {
  const parts: Array<string> = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expression.length; i++) {
    const c = expression[i];
    depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (depth === 0 && expression.startsWith("&&", i)) {
      parts.push(expression.slice(start, i));
      start = i + 2;
    }
  }
  parts.push(expression.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

export function checkSlotRequires(expression: string, context: SlotContext): Array<SlotFailure> {
  slotContext = context;
  const failures: Array<SlotFailure> = [];
  for (const part of conjuncts(expression)) {
    const match = requires.match(part);
    if (match.failed()) {
      console.warn(`Can't read slot requirement '${part}'`);
      continue;
    }
    if (slotSemantics(match).evaluate()) {
      continue;
    }
    if (part.includes("BoostsSlotted>")) {
      const pieces = [...part.matchAll(/BoostsSlotted>(\w+)/g)]
        .map((m) => m[1].toLowerCase())
        .filter((name) => context.slotted(name) > 0);
      failures.push({ kind: "unique", pieces });
    } else if (part.includes("char>arch")) {
      failures.push({
        kind: "archetype",
        archetypes: [...part.matchAll(/'Class_(\w+)'/g)].map((m) => m[1].toLowerCase()),
      });
    } else if (part.includes("char>level")) {
      failures.push({ kind: "level", level: Number(part.match(/\d+/)?.[0] ?? 50) });
    } else {
      failures.push({ kind: "other", expression: part });
    }
  }
  return failures;
}
