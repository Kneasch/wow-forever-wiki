# Best in slot gear

`specs.json` drives the **Best in slot gear** section of every class page (`/w/Mage#Best_in_slot_gear`). The lists are
worked out by `src/data/gear.js` from the item data the wiki already has; nothing in them is typed in by hand.

## How a list is made

For each class, spec and level in `levels` (15 to 60 in steps of five):

1. **Items**: every dungeon drop in `research/*.json` and every Blacksmithing item in
   `research/professions/blacksmithing.json` that has a slot and a required level. Left out: recipe items (`Plans:`,
   `Pattern:` ..., whose research records repeat the made item's stats), items with a random enchantment (their stats
   are not known), and trash drops without a known drop rate of at least 1/200 (random world drops).
2. **What the class can use**: the item's required level is at most the level; armour types from `armor` (the level each
   type can be worn from: Warriors and Paladins get plate at 40, Hunters and Shamans mail at 40, as in Classic);
   weapons from `weapons` (a two-handed sword, mace or axe is `Two-Hand Sword` and so on; other types are as Wowhead
   names them); the ranged slot from `ranged` (bows, guns, crossbows and thrown weapons, wands, or a relic: Libram,
   Totem or Idol); Blacksmithing items with a `classes` list only for those classes.
3. **Score**: the sum of the item's stats times the spec's `weights`. A slot gets the highest-scoring item, if it scores at
   least 1. Finger and trinket get the two best different items.
4. **Weapons**: each way of filling the hands in the spec's `hands` is tried, and the best total wins:
   `2h` (a two-handed weapon), `1h+shield`, `1h+offhand` (a held-in-off-hand item) and `dw` (two different one-handed
   weapons; for Warriors and Hunters from `dual_wield_level`). `main_hand_prefer` takes 15% off main-hand weapons of
   other types (Assassination and Subtlety Rogues want a dagger, Combat Rogues a sword).

## Weights

The weights are per point of a stat (per 1% for percentages), in the spec's own unit: attack power for physical damage,
spell damage for casters, healing for healers and roughly stamina for tanks. They are estimates in the spirit of the
usual Classic stat weights, not simulation results.

| Key | Stat |
|---|---|
| `str`, `agi`, `sta`, `int`, `spi` | primary stats |
| `armor` | armour, the item's own and bonus armour |
| `ap`, `rap` | attack power, ranged attack power |
| `hit`, `ranged_hit`, `crit` | `Improves your chance to hit / get a critical strike by N%` |
| `spell_hit`, `spell_crit` | the same `with spells` |
| `expertise` | `Reduces chance to be Dodged or Parried by N%` |
| `dmg`, `heal` | spell damage, healing (`damage and healing by up to N` counts for both) |
| `shadow`, `fire`, `frost`, `arcane`, `nature`, `holy` | damage of one school |
| `mp5` | mana per 5 seconds |
| `spell_pen` | `Your spells pierce N Magical Resistance` |
| `def`, `dodge`, `parry`, `block`, `block_value` | defence |
| `dps` | weapon DPS of a main-hand or two-handed weapon (`+N Weapon Damage` is added to it) |
| `oh_dps` | weapon DPS of an off-hand weapon |
| `ranged_dps`, `wand_dps` | DPS of a bow, gun or crossbow; of a wand |
| `proc` | per item level, for a weapon with a `Chance on hit:` effect |

Use effects, resistances and stats against one creature type are not scored.

## Not covered yet

- Quest rewards and items from other professions: the wiki has no stats for them yet. When their research has stats in
  the same shape (`stats` lines, `armor`, `weapon`), add them to `candidates()` in `src/data/gear.js`.
- Raid gear. The lists are dungeon and crafted gear only.
- Whether Forever changed armour or weapon proficiencies from Classic. Druids are not given polearms.
