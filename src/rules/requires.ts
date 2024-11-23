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
      = Compare ">" Primary  -- gt
      | Compare "==" Primary  -- eq
      | Primary

    Primary
      = "(" Exp ")" -- parens
      | Call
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

    identifier = letter (alnum | "_" | "?")*
    number = digit+
  }
`);

export function evaluate(hero: Hero) {
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const semantics = requires.createSemantics();
  semantics.addOperation("evaluate", {
    Addition_plus: (left, _, right) => left.evaluate() + right.evaluate(),
    Boolean_and: (left, _, right) => left.evaluate() && right.evaluate(),
    Boolean_or: (left, _, right) => left.evaluate() || right.evaluate(),
    Negation_boolean: (_, exp) => !exp.evaluate(),
    Compare_gt: (left, _, right) => left.evaluate() > right.evaluate(),
    Compare_eq: (left, _, right) => left.evaluate() === right.evaluate(),
    Primary_parens: (_left, exp, _right) => exp.evaluate(),
    Call(name, _left, arg, _right) {
      const func: string = name.evaluate();

      if (func === "ownPowerNum?") {
        return hero.powersByPool(arg.evaluate()).length;
      } else if (func === "Owned?") {
        // Owned is for badges, we just assume it is true
        return true;
      } else {
        console.warn(`Call of '${this.sourceString}' not implemented!`);
        return false;
      }
    },
    AttrRef_attr(_attrref, _dot, _ident) {
      return hero.tags.includes(this.sourceString);
    },
    HeroRef: (_dollar, exp) => {
      const attr: string = exp.evaluate();

      if (attr === "archetype") {
        return hero.archetype?.name;
      } else {
        console.warn(`Variable of '${exp}' not implemented!`);
        return "";
      }
    },
    ClassRef(_class, exp) {
      return exp.evaluate().toLowerCase();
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

export function filterEpics(archetype: string) {
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const semantics = requires.createSemantics();
  semantics.addOperation("evaluate", {
    Addition_plus: (left, _, right) => left.evaluate() + right.evaluate(),
    Boolean_and: (left, _, right) => left.evaluate() && right.evaluate(),
    Boolean_or: (left, _, right) => left.evaluate() || right.evaluate(),
    Negation_boolean: (_, exp) => !exp.evaluate(),
    Compare_gt: (left, _, right) => left.evaluate() > right.evaluate(),
    Compare_eq: (left, _, right) => left.evaluate() === right.evaluate(),
    Primary_parens: (_left, exp, _right) => exp.evaluate(),
    Call(name, _left, _arg, _right) {
      const func: string = name.evaluate();

      if (func === "ownPowerNum?") {
        return 0;
      } else if (func === "Owned?") {
        // Owned is for badges, we just assume it is true
        return true;
      } else {
        console.warn(`Call of '${this.sourceString}' not implemented!`);
        return false;
      }
    },
    AttrRef_attr(_attrref, _dot, _ident) {
      return false;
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
