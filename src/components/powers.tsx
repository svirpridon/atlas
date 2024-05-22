import Grid from "@mui/material/Unstable_Grid2";
import DropdownList from "react-widgets/DropdownList";
import Multiselect from "react-widgets/Multiselect";

import { Power } from "../rules/ruleset.ts";

class PowerPick {
  level: number;
  category: string | null;

  constructor(level: number, category: string | null = null) {
    this.level = level;
    this.category = category;
  }

  public placeholder(): string {
    const category = this.category ? ` (${this.category})` : "";
    return `Level ${this.level}${category} Power`;
  }
}

const picks = [
  new PowerPick(1, "Primary"),
  new PowerPick(1, "Secondary"),
  new PowerPick(2),
  new PowerPick(4),
  new PowerPick(6),
  new PowerPick(8),
  new PowerPick(10),
  new PowerPick(12),
  new PowerPick(14),
  new PowerPick(16),
  new PowerPick(18),
  new PowerPick(20),
  new PowerPick(22),
  new PowerPick(24),
  new PowerPick(26),
  new PowerPick(28),
  new PowerPick(30),
  new PowerPick(32),
  new PowerPick(35),
  new PowerPick(38),
  new PowerPick(41),
  new PowerPick(44),
  new PowerPick(47),
  new PowerPick(49),
];

interface IPowers {
  powers: Power[];
  powers_selected: Power[];
  setHero: any;
}

function renderPower({ item }: { item: Power }) {
  return <span>{item.display_name}</span>;
}

export default function Powers({ powers, powers_selected, setHero }: IPowers) {
  function Selector(pick: PowerPick, index: number) {
    const available = powers.filter(function (power: Power): boolean {
      // You can't select auto issued powers
      if (power.auto_issue) {
        return false;
      }
      // You can't select a power at level 1 that requires level 10
      if (power.available_level >= pick.level) {
        return false;
      }
      // FIXME: broken
      /*
      // You can't select a power that isn't part of this category
      if (pick.category && !pick.category.includes(power?.category)) {
        return false;
      }
      /* */
      return true;
    });

    return (
      <Grid container key={index} spacing={2}>
        <Grid xs={12} sm={5}>
          <DropdownList
            // filter me for pick's config...
            data={available}
            filter="contains"
            placeholder={pick.placeholder()}
            renderListItem={renderPower}
            renderValue={renderPower}
            textField="display_name"
          />
        </Grid>
        <Grid xs={12} sm={7}>
          <Multiselect data={["Accuracy", "Damage", "Endurance", "Recharge"]} placeholder="Slotting" />
        </Grid>
      </Grid>
    );
  }

  // Fake out usage
  console.log(powers_selected);
  console.log(setHero);

  // This needs to be smarter by dropping powers that were selected at a certain level from what
  // can be selected at later levels.
  return picks.map(Selector);
}
