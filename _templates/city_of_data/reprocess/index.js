module.exports = {
  helpers: {
    render: (path, data) => {
      const fs = require('fs');
      const ejs = require('ejs');
      let template;
      template = fs.readFileSync(path, "utf8");
      template = template.replace(/^---\n(.*)\n---/g, "");

      const output = ejs.render(template, data);
      return output;
    }
  },
  params: ({ args }) => {
    const fs = require('fs');
    const last = (name) => name.toLowerCase().split(".").pop();
    const load = (file) => JSON.parse(fs.readFileSync(`city_of_data/${file}`));
    let merge = [];
    const skipPowerSets = [
      "pool.fitness",
      "pool.gadgetry",
      "pool.utility_belt",
      "arachnos_soldiers.arachnos_soldier",
      "training_gadgets.training_and_gadgets",
      "widow_training.widow_training",
      "teamwork.teamwork",
    ];
    const toPath = (name) => name.toLowerCase().replace(/[.]/g, "/");

    // Load a single powerset
    const powerset = (path) => {
      // Path is "pool.experimentation"
      const index = load(`powers/${toPath(path)}/index.json`);
      let powers = index.power_names.map(
        (name) => load(`powers/${toPath(name)}.json`)
      );
      for ([name, add, conflict] of merge) {
        if (index.name == name) {
          powers = [...powers, ...add.powers];
          powers[0].requires = `!${conflict}`;
        }
      }
      return {...index, powers: powers};
    };

    // We have to augment the bane/crab/fortunata/night widow powersets with the base powers
    const arachnos_soldier = powerset("arachnos_soldiers/arachnos_soldier");
    const training_and_gadgets = powerset("training_gadgets/training_and_gadgets");
    const widow_training = powerset("widow_training/widow_training");
    const teamwork = powerset("teamwork/teamwork");
    merge = [
      ["Bane_Spider_Soldier", arachnos_soldier, "Training_Gadgets.Crab_Spider_Training"],
      ["Crab_Spider_Soldier", arachnos_soldier, "Training_Gadgets.Bane_Spider_Training"],
      ["Bane_Spider_Training", training_and_gadgets, "Arachnos_Soldiers.Crab_Spider_Soldier"],
      ["Crab_Spider_Training", training_and_gadgets, "Arachnos_Soldiers.Bane_Spider_Soldier"],
      ["Fortunata_Training", widow_training, "Teamwork.Widow_Teamwork"],
      ["Night_Widow_Training", widow_training, "Teamwork.Fortunata_Teamwork"],
      ["Fortunata_Teamwork", teamwork, "Widow_Training.Night_Widow_Training"],
      ["Widow_Teamwork", teamwork, "Widow_Training.Fortunata_Training"],
    ];

    // Given a category, load and return an array of powersets.
    const powersets = (category) => {
      return load(`powers/${category}/index.json`).powerset_names.filter(
        (name) => !skipPowerSets.includes(name)
      ).map(powerset);
    };

    const archetypes = load(`archetypes/index.json`).player_archetypes.map(
      (name) => {
        const at = load(`archetypes/${name}.json`);
        return {
          ...at,
          primaries: powersets(at.primary_category.toLowerCase()),
          secondaries: powersets(at.secondary_category.toLowerCase()),
        }
      }
    );
    const pools = powersets("pool");
    const epics = powersets("epic");

    // All the primary/secondary powerset names
    const main = archetypes.flatMap(
      (at) => [
        ...at.primaries.map((ps) => ps.name.toLowerCase()),
        ...at.secondaries.map((ps) => ps.name.toLowerCase()),
      ]
    );

    const boosts = powersets("boosts");

    return {
      ...args,
      ...load("index.json"), // revision: "whatever"
      archetypes: archetypes,
      epics: epics,
      pools: pools,
      main: [...new Set(main)],
      boosts: boosts,
      fields: [
        ["name", true],
        ["full_name", true],
        ["display_name", true],
        ["icon", true],
        ["requires", true],
        ["auto_issue", true],
        ["available_level", false],
        ["accuracy", false],
        ["range", false],
        ["activation_time", false],
        ["recharge_time", false],
        ["endurance_cost", false],
        ["boosts_allowed", true],
        ["allowed_boostset_cats", true],
        ["ignore_strength", true],
        ["strengths_disallowed", true]
      ],
    }
  },
}
