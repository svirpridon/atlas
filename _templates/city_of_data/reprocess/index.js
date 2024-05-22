module.exports = {
  params: ({ args }) => {
    const fs = require('fs');
    const last = (name) => name.toLowerCase().split(".").pop();
    const load = (file) => JSON.parse(fs.readFileSync(`city_of_data/${file}`));
    const skipPowerSets = ["pool.fitness", "pool.utility_belt"];
    const toPath = (name) => name.toLowerCase().replace(/[.]/g, "/");

    // Load a single powerset
    const powerset = (path) => {
      // Path is "pool.experimentation"
      const index = load(`powers/${toPath(path)}/index.json`);
      const powers = index.power_names.map(
        (name) => load(`powers/${toPath(name)}.json`)
      );
      return {...index, powers: powers};
    };

    // Given a category, load and return an array of powersets.
    const powersets = (category) => {
      return load(`powers/${category}/index.json`).powerset_names.filter(
        (name) => !skipPowerSets.includes(name)
      ).map(powerset);
    };

    const pools = powersets("pool");
    const epics = powersets("epic");

    const archetypes = load(`archetypes/index.json`).player_archetypes.map(
      (name) => {
        const at = load(`archetypes/${name}.json`);
        return {
          ...at,
          primaries: powersets(at.primary_category.toLowerCase()),
          secondaries: powersets(at.primary_category.toLowerCase()),
        }
      }
    );

    const main = archetypes.flatMap(
      (at) => [
        ...at.primaries.map((ps) => ps.name.toLowerCase()),
        ...at.secondaries.map((ps) => ps.name.toLowerCase()),
      ]
    );

    return {
      ...args,
      ...load("index.json"), // revision: "whatever"
      archetypes: archetypes,
      epics: epics,
      pools: pools,
      main: [...new Set(main)],
    }
  },
}
