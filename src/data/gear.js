// Best in slot gear for every class and spec, every five levels, for the class pages (src/data/classes.js).
// Not a page source of its own: classes.js calls gearSection(<class>) for each class page.
//
// The lists are worked out, not hand-picked: every item the wiki has stats for (the dungeon drops in research/*.json
// and the Blacksmithing items in research/professions/blacksmithing.json) is scored with the spec's stat weights
// from research/gear/specs.json, and the best item the class can use at each level goes in each slot.
// See research/gear/README.md for the rules and what is left out.
//
// The section is one { gear } block (src/components/GearPicker.vue): a table per spec and level, with Class, Spec
// and Level drop-downs that site/assets/gear.js works in the browser.
const fs = require('fs');
const path = require('path');
const { ROOT, json, dungeonFiles } = require('./research');
const D = require('../lib/doc');
const { article } = require('../lib/wiki');
const { normalize, rateOf, rateText } = require('./dungeons');

const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);

// ---------- Item stats ----------
// Stat lines -> numbers, by the keys the weights in research/gear/specs.json use
const SCHOOLS = ['shadow', 'fire', 'frost', 'arcane', 'nature', 'holy'];
const PRIMARY = { Strength: 'str', Agility: 'agi', Stamina: 'sta', Intellect: 'int', Spirit: 'spi', Armor: 'armor' };
const EQUIP = [
  [/^Increases damage and healing done by magical spells and effects by up to (\d+)/, (n) => ({ dmg: n, heal: n })],
  [/^Increases healing done by up to (\d+) and damage done by up to (\d+)/, (n, m) => ({ heal: n, dmg: m })],
  [/^Increases healing done by (?:magical spells and effects )?(?:by )?up to (\d+)/, (n) => ({ heal: n })],
  [/^Increases damage done by magical spells and effects by up to (\d+)/, (n) => ({ dmg: n })],
  [/^Increases damage done by (Shadow|Fire|Frost|Arcane|Nature|Holy) spells and effects by up to (\d+)/, (s, n) => ({ [s.toLowerCase()]: n })],
  [/^\+(\d+) Attack Power\.?$/, (n) => ({ ap: n })],
  [/^\+(\d+) Ranged Attack Power/, (n) => ({ rap: n })],
  [/^Improves your chance to hit with spells by (\d+)%/, (n) => ({ spell_hit: n })],
  [/^Improves your chance to hit with ranged weapons by (\d+)%/, (n) => ({ ranged_hit: n })],
  [/^Improves your chance to hit by (\d+)%/, (n) => ({ hit: n })],
  [/^Improves your chance to get a critical strike with spells by (\d+)%/, (n) => ({ spell_crit: n })],
  [/^Improves your chance to get a critical strike by (\d+)%/, (n) => ({ crit: n })],
  [/^Increased Defense \+(\d+)/, (n) => ({ def: n })],
  [/^Increases your chance to Dodge an attack by (\d+)%/, (n) => ({ dodge: n })],
  [/^Increases your chance to Parry an attack by (\d+)%/, (n) => ({ parry: n })],
  [/^Increases your chance to Block attacks with a shield by (\d+)%/, (n) => ({ block: n })],
  [/^Increases the block value of your shield by (\d+)/, (n) => ({ block_value: n })],
  [/^Reduces chance to be Dodged or Parried by (\d+)%/, (n) => ({ expertise: n })],
  [/^Your spells pierce (\d+) Magical Resistance/, (n) => ({ spell_pen: n })],
  [/^\+(\d+) Weapon Damage/, (n) => ({ weapon_damage: n })],
  [/^Restores (\d+) mana (?:every|per) 5 sec/, (n) => ({ mp5: n })],
];

function parseStats(it) {
  const s = { armor: it.armor || 0 };
  const add = (o) => { for (const [k, v] of Object.entries(o)) s[k] = (s[k] || 0) + Number(v); };
  let proc = false, random = false;
  for (const raw of [...(it.stats || []), ...(it.effects || [])]) {
    const line = String(raw).replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    let m;
    if (/Random enchantment/i.test(line)) random = true;
    else if ((m = line.match(/^([+-]\d+) (Strength|Agility|Stamina|Intellect|Spirit|Armor)$/))) add({ [PRIMARY[m[2]]]: Number(m[1]) });
    else if ((m = line.match(/^(\d+) Block$/))) add({ block_value: Number(m[1]) });
    else if ((m = line.match(/^\+(\d+) Block Value$/))) add({ block_value: Number(m[1]) });
    else if ((m = line.match(/^Restores \+?(\d+) mana per (\d+) sec/))) add({ mp5: (Number(m[1]) * 5) / Number(m[2]) });
    else if (/^Chance on hit:/.test(line)) proc = true;
    else if (line.startsWith('Equip: ')) {
      const text = line.slice(7).trim();
      for (const [re, f] of EQUIP) {
        const mm = text.match(re);
        if (mm) { add(f(...mm.slice(1))); break; }
      }
    }
  }
  return { s, proc, random };
}

// "+12 Int, +8 Spi, +14 spell damage and healing, 1% hit": the stats that matter, in a short form
const SHORT = [
  ['str', (n) => `${n > 0 ? '+' : ''}${n} Str`], ['agi', (n) => `${n > 0 ? '+' : ''}${n} Agi`], ['sta', (n) => `${n > 0 ? '+' : ''}${n} Sta`],
  ['int', (n) => `${n > 0 ? '+' : ''}${n} Int`], ['spi', (n) => `${n > 0 ? '+' : ''}${n} Spi`],
  ['ap', (n) => `+${n} AP`], ['rap', (n) => `+${n} ranged AP`], ['hit', (n) => `${n}% hit`], ['ranged_hit', (n) => `${n}% ranged hit`],
  ['crit', (n) => `${n}% crit`], ['spell_hit', (n) => `${n}% spell hit`], ['spell_crit', (n) => `${n}% spell crit`],
  ['expertise', (n) => `${n}% less dodged/parried`], ['def', (n) => `+${n} Defense`], ['dodge', (n) => `${n}% dodge`],
  ['parry', (n) => `${n}% parry`], ['block', (n) => `${n}% block`], ['block_value', (n) => `${n} block`],
  ['mp5', (n) => `${+n.toFixed(1)} mp5`], ['spell_pen', (n) => `${n} spell pen.`], ['weapon_damage', (n) => `+${n} weapon damage`],
];
function shortStats(c) {
  const { s } = c.parsed;
  const out = [];
  if (c.weapon) out.push(`${c.weapon.dps} DPS`);
  for (const [k, f] of SHORT) if (s[k]) out.push(f(s[k]));
  if (s.dmg && s.heal && s.dmg === s.heal) out.push(`+${s.dmg} spell damage and healing`);
  else {
    if (s.heal) out.push(`+${s.heal} healing`);
    if (s.dmg) out.push(`+${s.dmg} spell damage`);
  }
  for (const k of SCHOOLS) if (s[k]) out.push(`+${s[k]} ${k[0].toUpperCase() + k.slice(1)} damage`);
  if (c.parsed.proc) out.push('chance on hit');
  return out.join(', ');
}

// ---------- Candidate items ----------
const ARMOR_TYPES = new Set(['Cloth', 'Leather', 'Mail', 'Plate']);
const ONE_OR_TWO = new Set(['Sword', 'Mace', 'Axe']);
// A weapon's proficiency: "Two-Hand Sword" for two-handed swords, maces and axes, else its type
const kindOf = (it) => (ONE_OR_TWO.has(it.type) && it.slot === 'Two-Hand' ? `Two-Hand ${it.type}` : it.type);
const ARMOR_SLOTS = ['Head', 'Neck', 'Shoulder', 'Back', 'Chest', 'Wrist', 'Hands', 'Waist', 'Legs', 'Feet'];
// Recipe items (Plans: ..., Pattern: ...) carry the stats of what they make; they are not gear
const RECIPE_ITEM = /^(Plans|Pattern|Recipe|Formula|Schematic|Design|Manual):/;
const boe = (binding) => /equip/i.test(binding || '') || binding === 'BoE';
// Trash drops count only with a known drop rate of at least 1/200 (0.5%); the rest are random world drops
const MIN_TRASH_PCT = 0.5;

let cache = null;
function candidates() {
  if (cache) return cache;
  const icons = json('icons.json');
  const byKey = new Map(); // item id (or name) -> candidate
  const keyOf = (id, name) => (id ? `id:${id}` : `name:${name}`);
  const get = (it, icon) => {
    const k = keyOf(it.item_id, it.name);
    if (!byKey.has(k)) {
      byKey.set(k, {
        id: it.item_id ?? null, name: it.name, quality: it.quality || 'common', icon, slot: it.slot, type: it.type || null,
        kind: kindOf(it), req: it.required_level, ilvl: it.item_level, binding: it.binding, weapon: it.weapon || null,
        classes: it.classes || null, parsed: parseStats(it), drops: [], crafts: [],
      });
    }
    return byKey.get(k);
  };

  // Dungeon drops, with every dungeon that drops the item
  for (const d of dungeonFiles().map((f) => normalize(json(f)))) {
    const bosses = new Set(d.bosses.map((b) => b.name));
    for (const it of d.items) {
      if (!it.slot || it.required_level == null || RECIPE_ITEM.test(it.name)) continue;
      const rate = rateOf(it);
      if (it.source_type === 'trash' && !(rate && 100 / rate >= MIN_TRASH_PCT)) continue;
      const c = get(it, icons[it.item_id]);
      c.drops.push({ dungeon: d.dungeon, order: d.order ?? 99, source: it.source || null, boss: bosses.has(it.source), type: it.source_type, rate, level: d.level_range });
    }
  }

  // Blacksmithing: armour, shields and weapons it makes, with how the recipe is learned
  const bs = json('professions/blacksmithing.json');
  for (const r of bs.recipes) {
    const it = bs.items[r.creates.item_id];
    if (!it || !it.slot || it.required_level == null) continue;
    const c = get({ ...it, item_id: r.creates.item_id }, it.icon);
    c.crafts.push({
      profession: bs.profession, skill: r.required_skill, learned: r.learned,
      plans: r.plans.map((id) => ({ name: bs.items[id]?.name, ...bs.items[id] })).filter((p) => p.name),
    });
  }
  cache = [...byKey.values()].filter((c) => !c.parsed.random && (c.drops.length || c.crafts.length));
  return cache;
}

// ---------- Choosing the gear ----------
const RELIC = new Set(['Libram', 'Totem', 'Idol']);

function score(c, w, role) {
  const s = c.parsed.s;
  let total = 0;
  for (const [k, v] of Object.entries(s)) if (w[k] && k !== 'weapon_damage') total += w[k] * v;
  if (c.weapon) {
    const dps = c.weapon.dps + (s.weapon_damage ? s.weapon_damage / c.weapon.speed : 0);
    if (role === 'main') total += (w.dps || 0) * dps;
    else if (role === 'off') total += (w.oh_dps || 0) * dps;
    else if (role === 'ranged') total += (c.type === 'Wand' ? w.wand_dps : w.ranged_dps || 0) * dps || 0;
    if (c.parsed.proc && (role === 'main' || role === 'off')) total += (w.proc || 0) * (c.ilvl || 0);
  }
  return total;
}

function chooser(cls, spec, level) {
  const w = spec.weights;
  const armorOk = (c) => !ARMOR_TYPES.has(c.type) || (cls.armor[c.type] != null && cls.armor[c.type] <= level);
  const classOk = (c) => !c.classes || c.classes.includes(cls.name);
  const usable = candidates().filter((c) => c.req <= level && armorOk(c) && classOk(c));
  // The best items for a test, best first; ties go to the lower level requirement, then the name
  const ranked = (test, role, prefer) => usable.filter(test)
    .map((c) => ({ c, v: score(c, w, role) * (prefer && !prefer.includes(c.kind) ? 0.85 : 1) }))
    .filter((x) => x.v >= 1) // an item has to bring something: not a stray point of Spirit
    .sort((a, b) => b.v - a.v || a.c.req - b.c.req || a.c.name.localeCompare(b.c.name));

  const slots = [];
  for (const slot of ARMOR_SLOTS) slots.push({ slot, pick: ranked((c) => c.slot === slot)[0] });
  for (const slot of ['Finger', 'Trinket']) {
    const best = ranked((c) => c.slot === slot);
    slots.push({ slot: `${slot} 1`, pick: best[0] }, { slot: `${slot} 2`, pick: best.find((x) => x.c.name !== best[0]?.c.name) });
  }

  // Weapons: the best of the spec's ways to fill both hands
  const weaponOk = (c) => cls.weapons.includes(c.kind);
  const dw = spec.hands.includes('dw') && level >= (cls.dual_wield_level || 1);
  const twoHand = ranked((c) => c.slot === 'Two-Hand' && weaponOk(c), 'main');
  const mainHand = ranked((c) => (c.slot === 'Main Hand' || c.slot === 'One-Hand') && weaponOk(c), 'main', spec.main_hand_prefer);
  const shield = ranked((c) => c.slot === 'Off Hand' && c.type === 'Shield' && weaponOk(c));
  const frill = ranked((c) => c.slot === 'Held In Off-hand');
  const offWeapon = ranked((c) => (c.slot === 'One-Hand' || c.slot === 'Off Hand') && c.type !== 'Shield' && weaponOk(c), 'off');
  const sum = (...xs) => xs.reduce((n, x) => n + (x ? x.v : 0), 0);
  const combos = [];
  for (const h of spec.hands) {
    if (h === '2h' && twoHand[0]) combos.push({ main: twoHand[0], label: 'Two-hand' });
    if (h === '1h+shield' && mainHand[0]) combos.push({ main: mainHand[0], off: shield[0] });
    if (h === '1h+offhand' && mainHand[0]) combos.push({ main: mainHand[0], off: frill[0] });
    if (h === 'dw' && dw && mainHand[0]) {
      // the best pair of two different weapons
      let best = null;
      for (const m of mainHand.slice(0, 8)) {
        const o = offWeapon.find((x) => x.c.name !== m.c.name);
        if (!best || sum(m, o) > sum(best.main, best.off)) best = { main: m, off: o };
      }
      combos.push(best);
    }
  }
  combos.sort((a, b) => sum(b.main, b.off) - sum(a.main, a.off));
  const hands = combos[0] || {};
  const twoHanded = hands.main && hands.main.c.slot === 'Two-Hand';
  slots.push({ slot: twoHanded ? 'Two-hand' : 'Main hand', pick: hands.main });
  if (!twoHanded) slots.push({ slot: 'Off hand', pick: hands.off });

  // Ranged weapon, wand or relic
  const rangedOk = (c) => cls.ranged.includes(c.type) && (RELIC.has(c.type) ? c.slot === 'Relic' : ['Ranged', 'Thrown'].includes(c.slot));
  const relic = cls.ranged.some((t) => RELIC.has(t));
  slots.push({ slot: relic ? cls.ranged[0] : cls.ranged.includes('Wand') ? 'Wand' : 'Ranged', pick: ranked(rangedOk, 'ranged')[0] });
  return slots;
}

// ---------- How to get an item ----------
const SOURCE_TYPE = { rare: ' (rare spawn)' };
function dropSegs(x) {
  const rate = x.rate ? [` (${rateText(x.rate)})`] : [];
  if (x.type === 'trash' || !x.source) return ['Trash in ', D.link(x.dungeon), ...rate];
  return [x.boss ? D.link(x.source) : x.source, SOURCE_TYPE[x.type] || '', ' in ', D.link(x.dungeon), ...rate];
}
function craftSegs(x) {
  const learned = x.learned === 'start' ? ['known from the start']
    : x.learned === 'trainer' ? ['taught by a Blacksmithing trainer']
      : D.join(x.plans.map((p) => [
        D.link(p.name),
        ...(p.requires_spec ? [` (${p.requires_spec})`] : []),
        ...(p.dropped_by ? [`, dropped by ${p.dropped_by.npc}${p.dropped_by.drop_chance_pct != null ? ` (${p.dropped_by.drop_chance_pct}%)` : ''}`]
          : p.note ? [` (${p.note.replace(/\.$/, '')})`] : []),
      ]), '; ');
  return ['Crafted with ', D.link(x.profession), x.skill ? ` (skill ${x.skill})` : '', ': ', ...learned];
}
function obtainSegs(c) {
  const parts = [...c.drops.slice(0, 3).map(dropSegs), ...c.crafts.map(craftSegs)];
  const more = c.drops.length > 3 ? [[`and ${c.drops.length - 3} more`]] : [];
  return [
    ...D.join([...parts, ...more], '; '),
    ...(boe(c.binding) ? ['. ', D.i('Binds when equipped'), ', so it can also be bought from the Auction House.'] : []),
  ];
}

// ---------- The section ----------
const slugId = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function gearSection(className) {
  const conf = json('gear/specs.json');
  const cls = { name: className, ...conf.classes[className] };
  if (!conf.classes[className]) return null;
  const classFile = json(`classes/${className.toLowerCase()}.json`);
  const treeIcon = (tree) => classFile.trees?.find((t) => t.name === tree)?.icon;

  const panels = [];
  for (const spec of cls.specs) {
    let previous = new Set();
    for (const level of conf.levels) {
      const slots = chooser(cls, spec, level);
      const names = new Set(slots.filter((x) => x.pick).map((x) => x.pick.c.name));
      // the dungeons to run for this list, lowest level first (an item that drops in several counts its first)
      const dungeons = [...new Set(slots.flatMap((x) => (x.pick ? x.pick.c.drops.slice(0, 1) : []))
        .sort((a, b) => a.order - b.order).map((d) => d.dungeon))];
      const crafted = slots.some((x) => x.pick && !x.pick.c.drops.length);
      const rows = slots.map(({ slot, pick }) => {
        if (!pick) return [D.cell([slot]), D.cell([D.unknown('No item found in the researched data')]), D.cell(['–']), D.cell(['–']), D.cell(['–']), D.cell(['–'])];
        const c = pick.c;
        const isNew = previous.size && !previous.has(c.name);
        return [
          D.cell([slot]),
          D.cell([...iconSeg(c.icon), D.link(c.name, 'q-' + c.quality), ...(isNew ? [D.tag('Upgrade')] : [])]),
          D.cell([c.weapon || !c.type ? (c.type || c.slot) : c.type]),
          D.cell([String(c.req)], 'num'),
          D.cell([shortStats(c) || '–']),
          D.cell(obtainSegs(c)),
        ];
      });
      panels.push({
        spec: spec.id, level,
        heading: `${spec.name} ${className}, level ${level}`,
        caption: [
          `The best gear ${article(spec.name)} ${spec.name} ${className} (${spec.role.toLowerCase()}) can wear at level ${level}. `,
          ...(dungeons.length ? ['Dungeons to run: ', ...D.andList(dungeons.map((n) => [D.link(n)])), '. '] : []),
          ...(crafted ? ['Some pieces are made by ', D.link('Blacksmithing'), '. '] : []),
          ...(previous.size ? [D.tag('Upgrade'), ` marks items that are new since level ${level - 5}.`] : []),
        ],
        table: D.table(['Slot', 'Item', 'Type', 'Req. level', 'Key stats', 'How to get it'], rows, 'wikitable gear-table'),
      });
      previous = names;
    }
  }

  const index = json('classes/index.json').classes.filter((x) => x.file && conf.classes[x.name]);
  return D.section('Best_in_slot_gear', 'Best in slot gear', [
    { p: [`Pick a spec and a level to see the best gear a ${className} can wear at that level, slot by slot, and where each item comes from. The lists go up in steps of five levels, from ${conf.levels[0]} to ${conf.levels[conf.levels.length - 1]}. Choosing another class takes you to that class's page.`] },
    { p: [D.b('How the lists are made:'), ' every item the wiki has stats for (the dungeon drops and ', D.link('Blacksmithing'), ' items) is scored with stat weights for the spec, and the best item the class can use at that level goes in each slot. The weights are estimates, not simulation results, so treat close calls as a matter of taste. Quest rewards, other professions and random world drops are not included yet, because the wiki has no stats for them. Armour and weapon rules are those of Classic (for example, plate from level 40 for Warriors and Paladins, mail from level 40 for Hunters and Shamans).'] },
    {
      gear: {
        className,
        classes: index.map((x) => ({ id: slugId(x.name), name: x.name, icon: iconExists(x.icon) ? `/assets/icons/${x.icon}.jpg` : null, current: x.name === className })),
        specs: cls.specs.map((s) => ({ id: s.id, name: s.name, role: s.role, icon: iconExists(treeIcon(s.tree)) ? `/assets/icons/${treeIcon(s.tree)}.jpg` : null })),
        levels: [...conf.levels].reverse(),
        defaultSpec: cls.specs[0].id,
        defaultLevel: conf.levels[conf.levels.length - 1],
        panels,
      },
    },
  ]);
}

module.exports = { gearSection, candidates, chooser, parseStats };
