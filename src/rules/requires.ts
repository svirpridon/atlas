import * as ohm from "ohm-js";

import type { Power } from "./powers.ts";
import type { Hero } from "../models";

// The game's requirement expressions, with operators binding as in C: "!" tightest, then "+",
// comparisons, "&&" and "||".
const requires = ohm.grammar(String.raw`
  Requires {
    Exp
      = Or

    Or
      = Or "||" And  -- or
      | And

    And
      = And "&&" Compare  -- and
      | Compare

    Compare
      = Compare ">=" Sum  -- ge
      | Compare "<=" Sum  -- le
      | Compare ">" Sum  -- gt
      | Compare "==" Sum  -- eq
      | Compare "eq" string  -- streq
      | Sum

    Sum
      = Sum "+" Unary  -- plus
      | Unary

    Unary
      = "!" Unary  -- not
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

// What a requirement is checked against. Powers' requirements name the powersets and powers
// the character has; enhancements' slot requirements, its archetype, level and what's slotted.
interface Context {
  // The archetype's name ("brute").
  archetype: string;
  level: number;
  // Whether the character has a powerset or power, by its lowercase game name.
  owns: (tag: string) => boolean;
  // How many of the character's powers come from a pool ("Epic").
  ownPowerNum: (pool: string) => number;
  // How many of an enhancement (by lowercase name) are slotted elsewhere.
  slotted: (name: string) => number;
}

// A requirement turned into a function of what it's checked against, made once per expression.
type Check = (context: Context) => any;

/* eslint-disable @typescript-eslint/no-unused-vars */
const semantics = requires.createSemantics();
semantics.addOperation<Check>("compile", {
  Sum_plus(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) + b(context);
  },
  And_and(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) && b(context);
  },
  Or_or(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) || b(context);
  },
  Unary_not(_, exp) {
    const a = exp.compile();
    return (context: Context) => !a(context);
  },
  Compare_ge(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) >= b(context);
  },
  Compare_le(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) <= b(context);
  },
  Compare_gt(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) > b(context);
  },
  Compare_eq(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => a(context) === b(context);
  },
  // Names in the game's data change case ("Class_Brute", "class_brute").
  Compare_streq(left, _, right) {
    const [a, b] = [left.compile(), right.compile()];
    return (context: Context) => String(a(context)).toLowerCase() === String(b(context)).toLowerCase();
  },
  Primary_parens: (_left, exp, _right) => exp.compile(),
  Call(name, _left, arg, _right) {
    const [func, of] = [name.sourceString, arg.sourceString];
    if (func === "ownPowerNum?") {
      return (context: Context) => context.ownPowerNum(of);
    }
    if (func === "Owned?") {
      // Owned is for badges and patron arcs: taken to be done.
      return () => true;
    }
    console.warn(`Call of '${this.sourceString}' not implemented!`);
    return () => false;
  },
  AttrRef_attr(_attrref, _dot, _ident) {
    const tag = this.sourceString.toLowerCase();
    return (context: Context) => context.owns(tag);
  },
  HeroRef(_dollar, exp) {
    if (exp.sourceString === "archetype") {
      return (context: Context) => context.archetype;
    }
    console.warn(`Variable of '${exp.sourceString}' not implemented!`);
    return () => "";
  },
  ClassRef(_class, exp) {
    const archetype = exp.sourceString.toLowerCase();
    return () => archetype;
  },
  // A player's access level is 0 (staff have more).
  CharRef(_char, attr) {
    const name = attr.sourceString.toLowerCase();
    if (name === "arch") {
      return (context: Context) => `class_${context.archetype}`;
    }
    if (name === "level") {
      return (context: Context) => context.level;
    }
    return () => 0;
  },
  SlottedRef(_slotted, name) {
    const piece = name.sourceString.toLowerCase();
    return (context: Context) => context.slotted(piece);
  },
  identifier(_, _rest) {
    const text = this.sourceString;
    return () => text;
  },
  string(_open, _text, _close) {
    const text = this.sourceString.slice(1, -1);
    return () => text;
  },
  number(_) {
    const value = parseInt(this.sourceString);
    return () => value;
  },
});
/* eslint-enable @typescript-eslint/no-unused-vars */

// Each expression is read once: requirements are checked for every power on every change, and
// reading one takes far longer than checking it.
const checks = new Map<string, Check | null>();
function compile(expression: string): Check | null {
  const known = checks.get(expression);
  if (known !== undefined) {
    return known;
  }
  const match = requires.match(expression);
  const check: Check | null = match.succeeded() ? semantics(match).compile() : null;
  if (!check) {
    console.warn(`Can't read requirement '${expression}'`);
  }
  checks.set(expression, check);
  return check;
}

export function isAvailableForHero(hero: Hero) {
  return isAvailableFor(hero.archetype?.name || "", hero.tags, hero.powers);
}

// Tags name powersets and powers by their game names ("Brute_Defense.Shield_Defense"), which
// requirements match ignoring case.
export function isAvailableFor(archetype: string, tags: Array<string>, powers: Array<Power>) {
  const owned = new Set(tags.map((tag) => tag.toLowerCase()));
  const context: Context = {
    archetype,
    level: 50,
    owns: (tag) => owned.has(tag),
    ownPowerNum: (pool) => powers.filter((power) => power.pool === pool).length,
    slotted: () => 0,
  };
  return (power: Power): boolean => {
    // No requirements, can be used
    if (!power.requires) {
      return true;
    }
    const check = compile(power.requires);
    return !!check && !!check(context);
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

// A slot requirement's parts, each with its check, split once per expression.
const slotParts = new Map<string, Array<{ part: string; check: Check | null }>>();

export function checkSlotRequires(expression: string, slot: SlotContext): Array<SlotFailure> {
  let parts = slotParts.get(expression);
  if (!parts) {
    parts = conjuncts(expression).map((part) => ({ part, check: compile(part) }));
    slotParts.set(expression, parts);
  }
  const context: Context = { ...slot, owns: () => false, ownPowerNum: () => 0 };
  const failures: Array<SlotFailure> = [];
  for (const { part, check } of parts) {
    if (!check || check(context)) {
      continue;
    }
    if (part.includes("BoostsSlotted>")) {
      const pieces = [...part.matchAll(/BoostsSlotted>(\w+)/g)]
        .map((m) => m[1].toLowerCase())
        .filter((name) => slot.slotted(name) > 0);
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
