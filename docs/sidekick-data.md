# Plan: load game data from CoH Sidekick instead of City of Data v2

Status: steps 1–5 and 7 done (2026-12-10). Rylas is on hold.

## Workflow

```sh
npm run data:export   # bin-crawler reads the local install -> game_data/ (gitignored)
npm run data          # game_data/ -> src/data/*.ts + game_data/icons.json
npm run data:icons    # icons.json -> public/{powers,archetype,enhancements}/*.png
```

- `data:export` updates the `./sidekick` sparse clone (tools only:
  `tools/bin-crawler`, `tools/pigg-wrangler`). It then runs `export_powers` and
  `export_classes` against `$COH_ASSETS/live`, which defaults to the Proton install.
- We export from your own install instead of using Sidekick's committed
  `exported_powers/`. The 2026-12-10 export was byte-identical to theirs.
- The revision is `homecoming-<date of live/bin.pigg>`.
- `data:icons` writes only the icons the data refers to, and deletes any other PNG in those folders.
  - Power and archetype icons are the game's 32×32 art.
  - Enhancement icons are pre-composited 64×64 files: the icon over its frame.
- Known gaps (no runtime effect today):
  - `ignore_strength` is always false: the export records it only on individual effects.
  - `boostable` is guessed from the `crafted_` prefix: the parser reads BoostBoostable from
    the game files but doesn't export it. 94 pieces differ from City of Data.
  - Chain forks and chain-into are empty.
  - Chain/area expressions aren't constant-folded the way City of Data did them.
- The old data had wrong set-category bits: it was generated before the `2 ** n` fix in
  `defs.ts`, so flags above bit 30 had wrapped onto lower ones.

The sections below are the original research.

## Why

City of Data v2 is no longer updated. [CoH Sidekick](https://github.com/wednesdaywoe/CoH-Sidekick)
includes a parser (`tools/bin-crawler`) that reads the game client's own `.pigg`/`.bin` files and
writes "CoD2-compatible" JSON. That output is committed to their repo at `exported_powers/` and
refreshed after game patches.

We consume that output **only**. We don't copy any Sidekick code into atlas (the repo is
AGPL-3.0, and we don't want its planner design either), and we don't run their converter or
contract pipeline.

## Scope

- **Homecoming only.** The top level of `exported_powers/` is Homecoming. Skip the `rebirth/`,
  `thunderspy/` and `brainstorm/` subfolders.
- Power data, archetypes, enhancements, and power icons.

## Getting the data: a gitignored sparse clone

No git submodule: a submodule is committed (a pointer to a commit plus `.gitmodules`), not a
symlink. Instead, use a gitignored `./sidekick/` folder, like `/city_of_data` today, filled by an
npm script (`npm run data:fetch`):

```sh
git clone --depth 1 --filter=blob:none --sparse https://github.com/wednesdaywoe/CoH-Sidekick sidekick
git -C sidekick sparse-checkout set --no-cone \
  '/exported_powers/' '!/exported_powers/rebirth/' '!/exported_powers/thunderspy/' \
  '!/exported_powers/brainstorm/' \
  '/crates/app/assets/img/powers/'
```

- That's about 180 MB of JSON plus 13 MB of icons, out of an 83k-file repo.
- To update, run `git -C sidekick pull`.
- Version tracking: `data.ts` puts the Sidekick commit SHA (plus
  `_export_manifest.json`'s `parser_fingerprint`) into the `Ruleset` revision string. That way the
  committed `src/data/index.ts` records which data it was built from.

### Fallback: run the parser ourselves

If Sidekick goes quiet, `tools/bin-crawler` is stdlib-only Python and already supports a
Homecoming install under Wine (`~/.wine/drive_c/Games/Homecoming/assets`):

```sh
python -m bin_crawler.export_powers --output-dir <dir>
```

That needs a game install but nothing else from their project.

## Field mapping (`src/rules/data.ts`)

| atlas reads (CoD) | Sidekick export |
|---|---|
| `requires`: infix string | List of tokens in postfix order, e.g. `['Pool.Leadership.Defense','Pool.Leadership.Assault','\|\|']`. Convert it to the infix format the ohm grammar parses. |
| `allowed_boostset_cats` | `allowed_set_categories` (looks like the same values, e.g. `"To Hit Buff"`) |
| `max_targets_expression` | `max_targets_hit` (a number) |
| `effect_area`: `AoE` | `Sphere`; new values `Chain`, `Volume`, `Map`, `Touch` |
| `chain_forks`, `chain_target_expr`, `chain_effect_expr`, … | `chain_delay`, `chain_target_expression`, `chain_eff_expression` (postfix lists) |
| `ignore_strength`, `strengths_disallowed` | `strengths_disallowed` only where it's set; there's also a `global_strengths_disallowed` |
| powerset `index.json`: `name`, `display_fullname`, `power_names` | `key`, `display_name`, `powers` |
| category `index.json` (`powerset_names`) | Doesn't exist; list the category folder instead |
| `archetypes/index.json` + `archetypes/*.json` | `tables/*.json`; player ATs have `villain_rank === 0`; categories have odd case (`Blaster_RANGED`) |
| boost `boost_info` (`attuned`, `boostable`, `slot_requires`) | No `boost_info`. Work out `attuned` from the name prefix, and set membership from `boostsets.json`. `slot_requires` is top-level. |
| `index.json` `revision` | `_export_manifest.json` + Sidekick commit SHA |

The Arachnos/Widow tweaks (`add_requires`, `merge_powersets`, `skip_powersets`) carry over
unchanged.

**Check:** regenerate `src/data/index.ts` and `src/data/enhancements.ts`, then review
`git diff`. Every change should be either a real data update or a mapping bug.

## Power icons

**Sidekick doesn't generate icons in its pipeline.** It commits a ready-made folder,
`crates/app/assets/img/powers/`:

- 3,032 PNGs, 32×32 RGBA, about 13 MB.
- File names are the export's `icon` field, lowercased (`fireblast_fireball.png`). The app looks
  up `icon.toLowerCase()` there and shows `Unknown.png` when the file is missing.
- The folder was originally built from a live Homecoming client.
  `scripts/extract-power-icons.py` only fills gaps: it pulls icons that are still missing out of
  the client's texture `.pigg` files (using `tools/pigg-wrangler` + Pillow) and never overwrites an
  existing file.
- In a quick check, about 1,175 of 12,479 `icon` references in the export have no file. Most look
  like NPC/accolade/temp powers or references without an extension (`archery_heavy`). Re-measure
  against just the powers atlas loads.

This also fixes the problem noted in `src/components/powers.tsx` ("name isn't accurate to Rylas'
Icon pack"): the icon names and the data now come from the same source.

Sidekick also commits `img/Enhancements/` (IO Sets, Generic, Special, Overlay frames, …, about
2.3 MB), named Mids-style rather than by `icon` field. We could use it later.

### Plan

- Include `crates/app/assets/img/powers/` in the sparse checkout (above).
- Serve it at `/atlas/powers/`, e.g. a gitignored symlink `public/powers -> ../sidekick/crates/app/assets/img/powers`.
- In `data.ts`, write the icon names lowercased, and normalize the extension (some are `.tga`,
  `.ico`, or have none) to `.png`.
- Fall back to a placeholder when an icon is missing.
- **Open question:** the deploy build needs those icons too. Either run `data:fetch` in CI
  before `vite build`, or copy only the icons atlas uses into the repo.

### Rylas' icon pack as an overlay

The idea is to use the Sidekick/game icons as the base, and use Rylas' icon instead wherever he
has one.

- **Source:** a [Google Drive zip](https://drive.google.com/file/d/1IJaY1i6iF3CId8e0Mlp9fV94YvbAZlEq/view),
  about 41 MB. The newest files in it are dated 2024-11-12.
- **License:** the author says to use them
  ([forum thread](https://forums.homecomingservers.com/topic/8106-want-a-higher-res-version-of-a-power-icon/page/6/)).
  The attribution in `LICENSE.md` covers it.
- **What's in it:** about 1,600 power icons, each at 50px and 100px. It also has archetype,
  origin and alignment icons. It's organized as `<Group>/<Powerset display name>/<Abbrev>-<Power>-Icon50.png`,
  with groups for Melee, Armor, Blast, Control, Support, Assault, Manipulation, Pet, HEAT, VEAT,
  Pool, Ancillary and Patron sets. There are no incarnate, temporary, accolade or inherent icons.
- **Naming:** power names are abbreviated (`Fire-FBall`, `Fire-RoF`, `Fire-BB`), so matching
  on normalized names alone won't work. A quick test matched the folder to a powerset by display
  name, then the abbreviation to a power by word prefixes (`RoF` = **R**ain **o**f **F**ire).
  That matched **1,120 / 1,331 automatically (84%)**.
  - The misses are:
    - combined icons used by several AT variants (`FH-IH`, `RPDandTI`);
    - powers renamed since the pack was made (`BlazingBlast` is now Blazing Bolt);
    - initials that are ambiguous (`EA`, `PS`);
    - one folder with no Homecoming powerset (`Ninja Tool Mastery`).
  - Plan: generate a committed `rylas-map.json` (game `full_name` → Rylas file). Fix the
    misses by hand and spot-check the automatic matches, since a unique prefix match can still
    be wrong.
- **Order of lookup:** Rylas → Sidekick/game → placeholder. Decide it when `data.ts` generates
  the data, so each power has a single icon path at runtime.
- **Style concern:** Rylas' high-res redraws look different from the game's 32px icons. With
  per-power fallback, a powerset could show a mix of styles (renamed or new powers drawn in game
  style). Options:
  - a Rylas/game display toggle;
  - use Rylas only for a powerset he covers completely, so styles don't mix within a set;
  - try it and look. Decide after seeing it.

## Enhancement icons

Scope: basic IOs, set IOs (including ATOs, event, universal and superior sets), and special
enhancements (Hamidon/Synthetic Hamidon, Titan, Hydra, D-Sync, maybe Prestige). Not TO/DO/SO.

An enhancement icon in the game has two layers: the art, plus a frame on top that shows its
kind: plain IO, uncommon/rare/superior/PvP set rarity, attuned, HO, and so on.

**Sidekick doesn't use the game's names for these.** Its `img/Enhancements/` folder is art in
the style of Mids (Mids' Reborn), mostly 30×30 icons with 64×64 frames:

- `Generic/`: one per stat for basic IOs (`Acc.png`, `Damage.png`, …)
- `IO Sets/` (180), `Archetype/` (ATOs, 58), `Event/` (41), `Universal/`, `Prestige/`
- `Special/`: `HO*.png`, `TN*.png` (Titan), `HY*.png` (Hydra), `DSO_all.png` (one image
  for every D-Sync)
- `Overlay/`: the frames (`e_frame_IO`, `e_frame_rare`, `e_frame_attuned_superior`,
  `e_frame_HO`, …)

Their app reaches these through hand-written maps in `crates/app/src/view/icons.rs`: stat →
Generic file, set icon → folder, special family + id → file name, plus overrides for spelling
mismatches such as `TNTanzenite`.

**The game's own names are in the export.** Every boost's `icon` field names a game texture
(`e_icon_gen_damage_01.png`, `e_icon_luckofthegambler.png`, `e_icon_hamidon_01.png`,
`e_icon_dsync.png`), 321 different names in all. Sidekick has files for only 6 of them, so those
textures would have to come from the game client.

**Checked against a real install (2026-12-10): option B works.** The install is at
`~/Games/Homecoming/pfx/drive_c/Games/Homecoming/assets` (Proton prefix).

- **All 316 icons the data refers to were found.** The game layers `live/` on top of the original
  `issue24/` files:
  - 284 icons are in `issue24/stage2.pigg` (`texture_library/GUI/Icons/Enhancements/`);
  - 32 newer ones (e.g. `e_icon_dsync`, `e_icon_arctic_hysteria`) are in `live/texture_gui.pigg`;
  - where both have one, `live` wins.
  - Sidekick calls `issue24` a "decoy" for exporting *power data*. Here it's different: these
    textures are Homecoming's base layer, and the older icons exist only there.
- **Frames are split into left and right 32×64 halves**, spelled "orgin" in the game:
  - `e_orgin_invention_l/_r` for basic IOs;
  - `e_orgin_uncommon`, `_rare`, `_superior`, `_pvp` for set rarity;
  - `e_origin_attune`, `e_orgin_uncommonattune`, `e_origin_superiorattune`, `e_orgin_pvpattune` for
    attuned versions;
  - `e_orgin_uber` for Hamidon and D-Sync.
  - The game also has `e_number_frame_*` (level badge) and `e_attuned_infinity_symbol`.
- **Icon art is padded.** The art is 46×46 or 48×48, padded to 64×64 in the DDS. Crop it to the
  width and height in the `.texture` header, then center it on the 64×64 frame.
- **Draw order:** frame first, icon on top.
- **Tools:** `pigg_wrangler.pigg.PiggArchive` + `texture.decode_dds_to_rgba` work, and need no
  Pillow (PNG output via zlib). A trial composite matched how the game looks.
- **Still to do:** pick a frame for each boost. Basic IO → invention. Set IO → rarity from its set
  (`boostsets.json` group / conversion groups), attuned if `attuned_*`. HO, Synthetic HO, D-Sync,
  Titan, Hydra → uber. Check Synthetic HO and Titan/Hydra against the game.
- **Delivery:** commit the extracted PNGs (316 icons + about 30 frame halves, small) to atlas and
  layer them with CSS (frame as background, icon on top), or pre-composite one PNG per boost. Write
  a small extraction script in atlas that uses pigg-wrangler from the sparse checkout (add
  `tools/pigg-wrangler/` to it).

Two options:

- **A. Use Sidekick's Mids-style art.** It's ready now via the sparse checkout. We'd need our own
  name mapping in atlas, like their `icons.rs`: about 245 sets plus about 25 stats plus the
  specials, and it has to be kept up to date when new sets are added.
- **B. Extract the game's own icons once.** Read the 321 `e_icon_*` textures plus the `e_frame_*`
  frames from a Homecoming install's texture `.pigg` files. `tools/pigg-wrangler` reads them (it's
  what `extract-power-icons.py` uses, plus Pillow). Commit the small PNG set to atlas.
  - Pros: names match the data exactly, so no mapping is needed, and the art is the real game art.
  - Cons: needs a Homecoming install, and has to be re-run when new sets ship.

## Steps

1. `npm run data:fetch` script and `.gitignore` entries (`/sidekick`, `public/powers`).
2. Point `data.ts` at `sidekick/exported_powers`; get archetypes, categories and powersets
   loading.
3. Map the power fields in the table above, one row at a time, reviewing the generated diff.
4. Enhancements.
5. Power icons: symlink, name normalization, fallback, deploy question.
6. Rylas overlay: generate and hand-fix `rylas-map.json`, try it, decide on the mixed-style
   question.
7. Enhancement icons: option A or B (see above), then frames for each kind of enhancement.
8. Remove the `/city_of_data` dependency and the `hygen city_of_data` script. (Done.)

## Open questions

- (more to come)
