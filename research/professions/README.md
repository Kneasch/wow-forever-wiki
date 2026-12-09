# Profession research

Research data for the profession pages. `src/data/professions.js` turns it into pages. The plan for covering every
profession is in [docs/professions-plan.md](../../docs/professions-plan.md).

| File | What it holds |
|---|---|
| `index.json` | Every profession, grouped as gathering, production or secondary, for the Professions hub. `file` points at the profession's research file, or is `null` while its pages are not written. |
| `mining.json` | Mining: ranks, nodes, materials, smelting, camp features, sources, conflicts and gaps. |
| `herbalism.json` | Herbalism: ranks, herb nodes, herbs and seeds, camp features, quest objects, sources and gaps. No recipes. |
| `fishing.json` | Fishing: 24 pool objects, 25 fish and 1 other catch (Elemental Water), camp features, other items, sources and gaps. Pools have no skill or locations on the tooltip API, so they have no maps. |
| `skinning.json` | Skinning: ranks, the skill-by-creature-level formula and skill brackets (zones, beasts, materials; from guides), 104 example creatures checked on Wowhead, 31 leathers, hides and scales, camp features, trainers (guides), sources, conflicts and gaps. No nodes or recipes; extra rendering in `src/data/professions/skinning.js`. |
| `first-aid.json` | First Aid: 27 recipes (14 new in Forever: healing potions, poultices, tourniquets, Potent Anti-Venom), the recipe items that teach them (`recipe_items[]`), 25 products and venom sacs (`material_use_text` adds each item's Use text), camp features, sources, conflicts and gaps. No nodes. Pages come from `src/data/professions/first-aid.js`. |
| `tailoring.json` | Tailoring: 234 Classic recipe spells, 226 still making an item (spell tooltips, Classic skill from AtlasLoot Classic data), 337 pattern items (151 Classic, 186 new in Forever; `recipe_items[]`), 36 materials (cloth, bolts, thread, spider silk, dyes), camp features, sources, conflicts and gaps. Rendered by `src/data/professions/tailoring.js`. |
| `alchemy.json` | Alchemy: 172 recipes (66 new in Forever) with reagents, results and skill levels, 175 materials, camp features, sources, conflicts and gaps. Rendered by `src/data/professions/alchemy.js`. |
| `enchanting.json` | Enchanting: ranks, the Classic disenchanting table, 225 recipes (Classic and Forever, reagents and rods from spell tooltips), 69 Forever formula items, materials (dusts, essences, shards, rods, oils, wands, new crafted items), camp features, sources, conflicts and gaps. Its pages come from `src/data/professions/enchanting.js`. |
| `leatherworking.json` | Leatherworking: 496 recipes (6 starter, 80 trainer, 410 from pattern items, 280 new in Forever), specialisations, armor kits, Fel Leather, camp features, reagent items, sources, conflicts and gaps. Built by hand-assembled scripts from cached tooltips; 12 Adaptive patterns have no spell tooltip yet. |
| `cooking.json` | Cooking: 4 ranks, 105 recipes (36 Forever recipe items with skill levels and drop sources, 69 Classic spells without skill levels), 79 ingredient and dish items, 5 camp features, sources, conflicts and gaps. Pages are written by `src/data/professions/cooking.js`. |
| `blacksmithing.json` | Blacksmithing: 423 recipes from the Forever client (197 new in Forever) with skill-up colours, reagents, stations and plans; every item they make or use; specialisations, camp features, sources and gaps. See [Production professions](#production-professions). |
| `engineering.json` | Engineering: ranks, Gnomish/Goblin specialisations (guides), recipes (Forever and Classic schematics with the skill from the schematic item; trainer recipes with the skill from warcraft.wiki.gg), parts, camp features, sources, conflicts and gaps. Rendered by `src/data/professions/engineering.js`; `scripts/fetch-engineering.js` refreshes the schematic fields after `fetch-professions.js`. Recipe extra fields: `schematic_item_id`, `schematic`, `source` (trainer/schematic/quest), `source_note`, `specialisation`, `new_in_forever`, `tools[]`. |
| `object-scan.json` | Every gathering object (herb, mining node, fishing pool, chest) found by scanning object IDs on the tooltip API. Herbalism and Fishing start from it; chests are not used yet. See [Finding objects](#finding-objects). |

## Commands

```bash
NODE_USE_ENV_PROXY=1 node scripts/fetch-professions.js     # refresh every file from Wowhead (NODE_USE_ENV_PROXY only behind a proxy)
NODE_USE_ENV_PROXY=1 node scripts/fetch-recipes.js blacksmithing   # recipes of a production profession from the Forever client
node scripts/fetch-professions.js research/professions/mining.json
FETCH_CONCURRENCY=2 node scripts/fetch-professions.js research/professions/enchanting.json   # fewer parallel requests (default 6)
npm run dev                                                # see the pages live while editing
```

## Where the data comes from

The fetch script fills these fields from the Wowhead Forever tooltip API (`https://nether.wowhead.com/forever/tooltip/<type>/<id>`),
the same endpoint the dungeon research uses. Each type is authoritative only for the fields below. Everything else in a file is
written by hand and the script leaves it alone.

| Section | Endpoint | Fields it writes |
|---|---|---|
| `nodes[]` | `object/<id>` | `name`, `required_skill`, `zone_id`, `zone`, `zone_level`, `spawn_count`, `coords` |
| `materials[]` | `item/<id>` | `name`, `quality`, `icon`, `item_level`, `sell_price`, `max_stack`, `dropped_by` |
| `recipes[]` | `spell/<id>` | `name`, `icon`, `reagents[]`, `creates`, `description`, `tools[]` (only when the spell lists tools, such as an enchanting rod) |
| `camp[]` | `item/<blueprint id>` | `blueprint`, `name`, `required_skill`, `blueprint_source`, `effect`, `build_reagents[]` |
| `creatures[]` (Skinning) | `npc/<id>` | `name`, `level_min`, `level_max`, `type`, `classification`, `family`, `zone_id`, `zone`, `spawn_count` |
| `recipe_items[]` | `item/<id>` | `name`, `quality`, `icon`, `item_level`, `required_skill`, `required_reputation`, `teaches`, `sell_price`, `dropped_by` |

Limits of the tooltip API, which decide what has to be researched by hand:

- **Object tooltips map only one zone,** the one where that object spawns most. A node such as Copper Vein is several objects
  (1731, 2055, 3763, 103713), so listing every object gives a fuller zone list, but zones with only a few spawns can still be
  missing. The full list is on `www.wowhead.com/forever/object=<id>`, which needs a browser.
- **Object tooltips do not say what a node contains.** `contains` (item IDs) is hand-written. In `mining.json` it holds the
  Classic ore and stone; `nodes_contents_basis` says so on every page that shows it.
- **Spell tooltips do not give the skill a recipe needs.** `required_skill` on recipes is hand-written, and `skill_basis`
  records where it came from (`classic` = the Classic value, not yet confirmed for Forever).
- **There is no search.** New Forever items and objects were found by reading tooltips across ID ranges: items 248000-290500
  and objects 650000-662000. Forever's new objects seem to sit between about 610000 and 705000; only 650000-662000 has been read
  in full.

Coordinates are the zone map percentages (0-100) Wowhead gives. Pages pin them on the zone's map; see [research/maps](../maps/README.md).

## Profession file shape

Top level: `profession, kind, game_version, icon, summary, gather_verb, ranks[], tools[], abilities[], nodes[],
nodes_contents_basis, materials[], recipes[], recipes_unresearched[], recipe_section?, materials_note?, camp[],
other_items[], skill_up_rule, sources[], conflicts[], gaps[], fetched`. Herbalism adds `quest_objects[]`.

- `nodes[]`: `{ object_id, contains: [item_id], variant: null|"ooze", new_in_forever? }` plus the fetched fields.
  Objects with the same name share one page.
- `materials[]`: `{ item_id, kind: ore|stone|gem|bar|herb|seed|tool, new_in_forever?, scarce?, note? }` plus the fetched
  fields. Every material gets an item page. When a material has the same name as a node (Peacebloom the herb and the
  Peacebloom plant), the two share one page: the item's infobox and sections plus the node's skill, locations and contents.
- Wording that differs by profession: `gather_verb` starts the node pages' "<verb> it gives ..." sentence (Mining:
  "Mining"; Herbalism: "Gathering"). `recipe_section` (`{ id, label, intro }`) adds a recipe table to the profession page
  for a gathering profession that has its own recipes (Mining's Smelting). `materials_note` ends the Materials section.
- Fishing pools differ from nodes in two ways: no required skill and no mapped spawns. `node_word` ("pool") names them,
  `gather_phrase` replaces "<verb> it gives" ("Fishing in it catches"), `nodes_label` and `nodes_intro` head and introduce
  the node table, and `node_skill_note` and `node_locations_note` replace the Skill bar and the location maps. The node
  table drops its Requires, Skill-up and Main zones columns when no node has them. `ranks_note` replaces the sentence under
  the rank table when the max skill is not from the Forever tooltips (Fishing's is not). Material kinds `fish` and `catch`
  (things fished up that are not fish, such as Elemental Water) get their own tables.
- `quest_objects[]` (Herbalism): objects that need the profession but are not nodes, such as Gloom Weed. Recorded, no pages.
- `recipes[]`: `{ spell_id, required_skill, skill_basis }` plus the fetched fields.
- Enchanting (`enchanting.json`, rendered by `src/data/professions/enchanting.js`) adds: `recipes[].skill_basis`
  `"formula"` (skill from the Forever formula item) or `"classic"`, `recipes[].source_note`, `recipes[].new_in_forever`;
  `formulas[]` (`{ item_id, name, quality, required_skill, spell_id, teaches, reputation, dropped_by }`, read from the item
  tooltips by the research scan, not by the fetch script); `disenchanting` (the Classic table, by item-level band);
  materials kinds `dust|essence|shard|rod|oil|wand|reagent|crafted` with an optional `disenchant` note; `camp_notes[]`.
- `recipes_unresearched[]`: recipes that guides describe but whose spell is not on the tooltip API yet:
  `{ name, required_skill, reagent_item_ids, creates_item_id, note }`.
- `recipe_items[]` (production professions): `{ item_id, new_in_forever, classic_spell_id? }` plus the fetched `name, quality, icon,
  required_skill, teaches_spell_id, binds_on_pickup, creates, reagents[], dropped_by`. A pattern item gives the Forever skill level.
- A profession with its own renderer has `src/data/professions/<file name>.js` exporting `pages(data, withPages, index)`;
  `src/data/professions.js` uses it instead of the gathering renderer.
- `camp[]`: `{ blueprint_item_id, placed_item_id, kind: blueprint|item, note?, effect_note? }` plus the fetched fields.
  `effect_note` replaces the fetched effect when Wowhead's text is broken (the Lodestone's bonus does not render).

## Finding objects

The tooltip API has no search, so herb nodes were found by reading every object ID in ranges: 1-5,000, 140,000-145,000
and 175,000-185,000 (where Classic's gathering objects are) and 600,000-720,000 (Forever's new objects), keeping every
object whose tooltip says Herb, Mining Node, Fishing Pool or Chest, or "Requires <Profession> (N)". The results are kept in
`object-scan.json`, so later professions (and treasure pages) can start from them. The scan is a one-off research step: about 140,000
requests at 6 at a time.

A page title must not also be a dungeon item: the build (`collectPages()` in `src/build/render.js`) stops with an error
when two page sources would write the same page.

## Production professions

A production profession's file has `recipe_source: "client"`. Its `recipes[]`, `items{}` and `client` are written by
`scripts/fetch-recipes.js`, and `scripts/fetch-professions.js` then only refreshes its camp features. The recipes come
from the Forever client's own tables on wago.tools (product `wowf`), which answer what the tooltip API cannot:

| Client table | Gives |
|---|---|
| `SkillLineAbility` | every spell of the skill line (Blacksmithing is 164); the skill where a recipe turns yellow and grey (green is halfway); recipes known from the start |
| `SpellName`, `SpellEffect`, `SpellReagents` | name, created item and count, reagents and counts |
| `SpellTotems`, `SpellCastingRequirements` | the tool (Blacksmith Hammer) and station (Anvil, Master Forge, Black Anvil) |
| `ItemEffect`, `ItemXItemEffect` | which items teach the recipe: the plans |
| `Item` | slot and armor or weapon type of what is made, for the recipe categories |

The Wowhead Forever tooltip API adds item names, quality, icons and item levels, and for plans their required skill,
specialisation (`requires_spec`), drop source (`dropped_by`) and any reputation or quest line (`note`).

- `recipes[]`: `{ spell_id, name, learned: start|trainer|plans, required_skill, skill_up: { yellow, green, grey },
  station, tool, reagents: [{ item_id, count }], creates: { item_id, count }, plans: [item_id], new_in_forever }`.
  `required_skill` is the lowest skill of the recipe's plans. The client does not say what skill a trainer asks for, so
  it is `null` for most trainer recipes.
- `items{}`: item ID -> `{ name, quality, icon, item_level, slot?, type?, category }`, plus the plan fields above.
- `client`: the build, and the recipes left out (below).

The client still carries recipes from other Classic versions. A recipe is kept when its spell ID is 1230000 or above
(Forever's own), or when it is a Classic recipe (below 400000) whose created item is on Wowhead Forever and, if plans
teach it, one of its plans is too. Season of Discovery recipes (400000-1229999) are counted in `client` and left out;
Classic recipes left out are listed in `client.classic_left_out` and named on the profession page.
