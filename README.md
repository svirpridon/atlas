# Atlas

A City of Heroes (Homecoming) character planner, built as a single page app, where the build is stored in the URL. Want to share a build? Just send someone the link.

# Development

Atlas uses [mise](https://mise.jdx.dev) to manage tool versions. With mise installed and activated in your shell:

```sh
mise trust
mise install
npm ci
npm run dev
```

`npm run dev:host` serves it to the local network as well, to try it on a phone. `npm run lint` fixes what it can; the pre-commit hook only checks (`npm run lint:check`, `tsc`, the tests), so a commit never differs from what was checked.

## Trying a pull request

Each pull request's Test run builds the site and keeps it for a week: download `site` from the Artifacts on the run's summary page (or `gh run download <run id> -n site -D site`), then serve it from a checkout of atlas:

```sh
npx vite preview --outDir site
```

and open <http://localhost:4173/atlas/>. A build from someone else's pull request is their code running in your browser, so read the change first.

## Game data and graphics

Power data and graphics come straight from the game client. They are read from a local Homecoming install with [CoH Sidekick](https://github.com/wednesdaywoe/CoH-Sidekick)'s tools: `bin-crawler` for the power data, and `pigg-wrangler` for the textures in the game's `.pigg` files. Sidekick is cloned into `./sidekick` (gitignored); none of its code is copied into atlas.

```sh
npm run data:export   # Sidekick's bin-crawler reads the install -> game_data/
npm run data          # game_data/ -> src/data/*.ts
npm run data:icons    # the icons the data uses, from the game's piggs -> public/
```

Set `COH_ASSETS` to the install's `assets` folder if it isn't in the default Proton location. See [docs/sidekick-data.md](docs/sidekick-data.md) for details.

## Build archive

The slotting suggestions (quickslotting) and "Make a basic build" are counted from icesphere's archive of Mids Reborn builds (`scripts/favorites.ts`, `scripts/autobuild.ts`). The archive isn't in this repo; only the counts made from it are.

## How it's written

Atlas's code is written both by hand and with an LLM (Claude).

# License

See [LICENSE.md](LICENSE.md). In short: the game's graphics and data are © Cryptic Studios / NCsoft, and atlas's own code is [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).
