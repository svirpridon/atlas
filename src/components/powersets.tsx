import { iconColors } from "../data/icon-colors.ts";
import { Power, PowerSet } from "../rules";
import { iconicPowers } from "../rules/iconic.ts";
import { powerIcon } from "./paths.ts";

// A powerset is shown with its iconic power's icon and that icon's ring color.

export function iconicPower(set: PowerSet): Power | undefined {
  const candidates = iconicPowers[set.display_name] ?? [];
  for (const name of candidates) {
    const power = set._powers.find((p) => p.display_name === name);
    if (power) {
      return power;
    }
  }
  return set._powers[0];
}

export function setColor(set: PowerSet): string {
  return iconColors[iconicPower(set)?.icon ?? ""] ?? "#888888";
}

export function SetIcon({ set, size = 18 }: { set: PowerSet; size?: number }) {
  const power = iconicPower(set);
  return power ? <img className="powerset-icon" src={powerIcon(power)} width={size} height={size} alt="" /> : null;
}
