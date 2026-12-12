import type { Hero, Slot } from "../models";

// Build validation in the UI: anything the game wouldn't allow gets the "invalid" class (a
// thin red outline) and a tooltip listing what's wrong; a slot that's only questionable, the
// "warning" class (yellow).

// A tooltip with what's wrong appended, one problem per line.
export function withProblems(text: string, problems: Array<string> = []): string {
  return [text, ...problems.map((problem) => `⚠ ${problem}`)].join("\n");
}

// A slot's validation class and tooltip.
export function slotProblems(hero: Hero, slot: Slot, text: string): { status: string; title: string } {
  const errors = hero.validation.slots.get(slot) ?? [];
  const warnings = hero.validation.slotWarnings.get(slot) ?? [];
  const status = errors.length ? "invalid" : warnings.length ? "warning" : "";
  return { status, title: withProblems(text, [...errors, ...warnings]) };
}
