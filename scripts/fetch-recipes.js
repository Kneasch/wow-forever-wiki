#!/usr/bin/env node
// Build a production profession's recipe list from the WoW Forever client tables on wago.tools, plus the
// Wowhead Forever tooltip API for what the client does not say (plan sources, icons, quality).
// Usage: NODE_USE_ENV_PROXY=1 node scripts/fetch-recipes.js [blacksmithing] [--build 1.60.1.71309]
// (NODE_USE_ENV_PROXY only behind a proxy: Node's built-in fetch ignores HTTPS_PROXY without it.)
//
// Writes these fields of research/professions/<profession>.json and leaves every other field alone:
//   recipes[]   every recipe of the profession's skill line that is in Forever (see inForever below)
//   items{}     every item the recipes make or use, and every plan: name, quality, icon, item level,
//               slot and type (from the client Item table); the items recipes make also get what their
//               tooltip shows (see parseTooltip), for their wiki pages
//   client      the client build the recipes came from, and the client recipes left out
// Item icons are added to research/icons.json and downloaded to site/assets/icons/, like fetch-professions.js.
//
// Client tables (https://wago.tools/db2/<table>/csv?build=<build>, product "wowf" is WoW Forever):
//   SkillLineAbility         the skill line's spells; TrivialSkillLineRankLow/High are the skill where a recipe
//                            turns yellow and grey (green is halfway); AcquireMethod 1 = known from the start
//   SpellName                recipe names
//   SpellEffect              effect 24 = create item (EffectItemType, EffectBasePointsF = count);
//                            effect 36 = learn spell (the spell a plan item casts teaches the recipe)
//   SpellReagents            reagents and counts
//   SpellTotems              tools (TotemCategory 162 = Blacksmith Hammer)
//   SpellCastingRequirements RequiresSpellFocus: the station (SpellFocusObject: 1 Anvil, 2261 Master Forge, ...)
//   ItemEffect, ItemXItemEffect   which items cast the teaching spell: the plans
//   Item                     class, subclass and inventory type of each item (for slot and type)
//   ItemSparse               a plan's required skill (RequiredSkillRank)
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'research', 'professions');
const ICON_MAP = path.join(ROOT, 'research', 'icons.json');
const ICON_DIR = path.join(ROOT, 'site', 'assets', 'icons');
const WAGO = 'https://wago.tools';
const API = (type, id) => `https://nether.wowhead.com/forever/tooltip/${type}/${id}`;
const IMAGE = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;
const QUALITY = ['poor', 'common', 'uncommon', 'rare', 'epic', 'legendary'];
const SKILL_LINES = { blacksmithing: 164 };
const TOTEMS = { 162: 'Blacksmith Hammer', 167: 'Hammer Pick' };

const args = process.argv.slice(2);
const buildArg = args.includes('--build') ? args[args.indexOf('--build') + 1] : null;
const names = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--build');
const professions = names.length ? names : Object.keys(SKILL_LINES);

async function get(url, as = 'json') {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (wow-forever-wiki fetch-recipes)' } });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'json' ? await res.json() : as === 'text' ? await res.text() : Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) { console.warn(`  failed ${url}: ${e.message}`); return null; }
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}
async function pool(items, fn, n = 6) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()); }));
}

// RFC 4180 CSV, as wago.tools writes it
function parseCsv(s) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; } else if (c === '"') q = false; else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
}
async function table(name, build) {
  const csv = await get(`${WAGO}/db2/${name}/csv?build=${build}`, 'text');
  if (!csv) throw new Error(`could not read ${name} for build ${build}`);
  return parseCsv(csv);
}
async function latestBuild() {
  const builds = await get(`${WAGO}/api/builds`);
  return builds.wowf[0].version;
}

const text = (html) => html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Item class/subclass/inventory type from the client Item table, as words
const SLOTS = { 1: 'Head', 2: 'Neck', 3: 'Shoulder', 5: 'Chest', 6: 'Waist', 7: 'Legs', 8: 'Feet', 9: 'Wrist', 10: 'Hands', 11: 'Finger', 13: 'One-Hand', 14: 'Off Hand', 15: 'Ranged', 16: 'Back', 17: 'Two-Hand', 20: 'Chest', 21: 'Main Hand', 22: 'Off Hand', 23: 'Held In Off-hand', 25: 'Thrown' };
const ARMOR = { 0: 'Miscellaneous', 1: 'Cloth', 2: 'Leather', 3: 'Mail', 4: 'Plate', 6: 'Shield' };
const WEAPON = { 0: 'Axe', 1: 'Axe', 2: 'Bow', 3: 'Gun', 4: 'Mace', 5: 'Mace', 6: 'Polearm', 7: 'Sword', 8: 'Sword', 10: 'Staff', 13: 'Fist Weapon', 14: 'Miscellaneous', 15: 'Dagger', 16: 'Thrown' };
function kindOf(it) {
  if (!it) return { category: null, slot: null, type: null };
  const cls = Number(it.ClassID), sub = Number(it.SubclassID), inv = Number(it.InventoryType);
  if (cls === 2) return { category: 'weapon', slot: SLOTS[inv] || null, type: WEAPON[sub] || 'Weapon' };
  if (cls === 4) return { category: sub === 6 ? 'shield' : 'armor', slot: SLOTS[inv] || null, type: ARMOR[sub] || null };
  if (cls === 0) return { category: 'consumable', slot: null, type: null };
  if (cls === 7) return { category: 'trade', slot: null, type: null };
  if (cls === 9) return { category: 'recipe', slot: null, type: null };
  return { category: 'other', slot: null, type: null };
}

// What an item's Wowhead tooltip shows, as data: binding, armor, weapon damage, stats, effects, set, ...
// Only the fields the tooltip has are set. sell_price is in copper.
function parseTooltip(html) {
  const out = {};
  const num = (re) => { const m = html.match(re); return m ? Number(m[1]) : null; };
  // The item set: name, pieces and bonuses; cut out before the line-by-line pass
  const set = html.match(/<a href="\/forever\/item-set=(\d+)[^"]*"[^>]*>([^<]+)<\/a> \(0\/(\d+)\)/);
  if (set) {
    out.set = {
      id: Number(set[1]), name: set[2],
      pieces: [...html.matchAll(/<!--si(\d+)--><a [^>]*>([^<]+)<\/a>/g)].map((m) => ({ item_id: Number(m[1]), name: m[2] })),
      bonuses: [...html.matchAll(/\((\d+)\) Set\s*:\s*(.+?)<\/span>/g)].map((m) => ({ pieces: Number(m[1]), text: text(m[2]).trim() })),
    };
    html = html.replace(/<br \/><span class="q"><a href="\/forever\/item-set=[\s\S]*?(?=<br><!--pvpEquip-->|<!--pvpEquip-->)/, '');
  }
  const copper = (num(/moneygold">(\d+)/) || 0) * 10000 + (num(/moneysilver">(\d+)/) || 0) * 100 + (num(/moneycopper">(\d+)/) || 0);
  const lines = text(html.replace(/\s*\n\s*/g, '').replace(/<table/g, '\n<table').replace(/<\/(td|th)>/g, '\t').replace(/<\/(tr|div|table)>/g, '\n').replace(/<div[^>]*>/g, '\n'))
    .split('\n').map((l) => l.replace(/\t+/g, '\t').trim().replace(/^\t|\t$/g, '')).filter(Boolean);
  const stats = [], effects = [];
  for (const l of lines.slice(1)) {
    let m;
    if (/^Item Level/.test(l) || /^Sell Price/.test(l) || l === 'Crafting Reagent' || l === 'Crafted') continue;
    else if (/^Binds /.test(l)) out.binding = l;
    else if (/^Unique/.test(l)) out.unique = l;
    else if ((m = l.match(/^([\d.]+) - ([\d.]+) Damage\s*Speed ([\d.]+)/))) out.weapon = { damage_min: Number(m[1]), damage_max: Number(m[2]), speed: Number(m[3]) };
    else if ((m = l.match(/^\(([\d.]+) damage per second\)/))) out.weapon = { ...out.weapon, dps: Number(m[1]) };
    else if ((m = l.match(/^(\d+) Armor$/))) out.armor = Number(m[1]);
    else if ((m = l.match(/^Durability \d+ \/ (\d+)/))) out.durability = Number(m[1]);
    else if ((m = l.match(/^Requires Level (\d+)/))) out.required_level = Number(m[1]);
    else if ((m = l.match(/^Max Stack: (\d+)/))) out.max_stack = Number(m[1]);
    else if ((m = l.match(/^Classes: (.+)/))) out.classes = m[1].split(/,\s*/);
    else if (/^(Equip|Use|Chance on hit):/.test(l)) effects.push(l);
    else if (/^".*"$/.test(l)) out.description = l.slice(1, -1);
    else if (/\t/.test(l)) continue; // slot and type: from the client Item table
    else if (/^Requires /.test(l)) out.requires = [...(out.requires || []), l];
    else stats.push(l);
  }
  if (stats.length) out.stats = stats;
  if (effects.length) out.effects = effects;
  if (copper) out.sell_price = copper;
  return out;
}

async function fetchProfession(prof, build, icons) {
  const file = path.join(DIR, `${prof}.json`);
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  const skillLine = String(SKILL_LINES[prof]);
  console.log(`${prof}: reading client tables (build ${build})`);
  const [sla, spellNames, effects, reagents, totems, casting, focus, itemEffects, itemX, itemRows, sparse] = await Promise.all(
    ['SkillLineAbility', 'SpellName', 'SpellEffect', 'SpellReagents', 'SpellTotems', 'SpellCastingRequirements', 'SpellFocusObject',
      'ItemEffect', 'ItemXItemEffect', 'Item', 'ItemSparse'].map((t) => table(t, build)),
  );
  const byId = (rows, key = 'ID') => new Map(rows.map((r) => [r[key], r]));
  const spellName = byId(spellNames);
  const reagentOf = byId(reagents, 'SpellID');
  const totemOf = byId(totems, 'SpellID');
  const focusOf = byId(casting, 'SpellID');
  const focusName = byId(focus);
  const item = byId(itemRows);
  const sparseOf = byId(sparse);
  const effectsOf = new Map();
  for (const e of effects) {
    if (!effectsOf.has(e.SpellID)) effectsOf.set(e.SpellID, []);
    effectsOf.get(e.SpellID).push(e);
  }
  // recipe spell -> spells that teach it (a plan's use spell has a "learn spell" effect)
  const taughtBy = new Map();
  for (const e of effects) {
    if (e.Effect === '36' && e.EffectTriggerSpell !== '0') {
      if (!taughtBy.has(e.EffectTriggerSpell)) taughtBy.set(e.EffectTriggerSpell, []);
      taughtBy.get(e.EffectTriggerSpell).push(e.SpellID);
    }
  }
  const itemsOfEffect = new Map();
  for (const x of itemX) {
    if (!itemsOfEffect.has(x.ItemEffectID)) itemsOfEffect.set(x.ItemEffectID, []);
    itemsOfEffect.get(x.ItemEffectID).push(x.ItemID);
  }
  const effectsBySpell = new Map();
  for (const e of itemEffects) {
    if (!effectsBySpell.has(e.SpellID)) effectsBySpell.set(e.SpellID, []);
    effectsBySpell.get(e.SpellID).push(e.ID);
  }
  const plansOf = (spell) => [...new Set([spell, ...(taughtBy.get(spell) || [])]
    .flatMap((s) => (effectsBySpell.get(s) || []).flatMap((id) => itemsOfEffect.get(id) || [])))].map(Number).sort((a, b) => a - b);

  // Every ability of the skill line that makes an item
  let recipes = sla.filter((r) => r.SkillLine === skillLine).flatMap((r) => {
    const id = r.Spell;
    const made = (effectsOf.get(id) || []).find((e) => e.Effect === '24' || e.Effect === '157');
    if (!made || !spellName.get(id)) return [];
    const rg = reagentOf.get(id);
    const list = [];
    for (let i = 0; i < 8; i++) if (rg && rg[`Reagent_${i}`] !== '0') list.push({ item_id: Number(rg[`Reagent_${i}`]), count: Number(rg[`ReagentCount_${i}`]) });
    const yellow = Number(r.TrivialSkillLineRankLow), grey = Number(r.TrivialSkillLineRankHigh);
    const f = focusOf.get(id)?.RequiresSpellFocus;
    const t = totemOf.get(id)?.RequiredTotemCategoryID_0;
    return [{
      spell_id: Number(id),
      name: spellName.get(id).Name_lang,
      learned: r.AcquireMethod === '1' ? 'start' : null, // trainer or plans: decided below
      required_skill: Number(r.MinSkillLineRank) > 1 ? Number(r.MinSkillLineRank) : null,
      skill_up: { yellow, green: Math.floor((yellow + grey) / 2), grey },
      station: f && f !== '0' ? focusName.get(f)?.Name_lang || `spell focus ${f}` : null,
      tool: t && t !== '0' ? TOTEMS[t] || `tool ${t}` : null,
      reagents: list,
      creates: { item_id: Number(made.EffectItemType), count: Math.max(1, Math.round(Number(made.EffectBasePointsF) || 1)) },
      plans: plansOf(id),
      new_in_forever: Number(id) >= 1230000,
    }];
  });

  // Items: names, quality and icons from Wowhead; plans also give their required skill and source
  const ids = new Set(recipes.flatMap((r) => [r.creates.item_id, ...r.reagents.map((x) => x.item_id), ...r.plans]));
  const madeIds = new Set(recipes.map((r) => r.creates.item_id));
  const items = {};
  let done = 0;
  await pool([...ids], async (id) => {
    const t = await get(API('item', id));
    if (++done % 100 === 0) console.log(`  ${done}/${ids.size} items`);
    if (!t || t.error) return;
    const html = t.tooltip;
    const tt = text(html);
    const k = kindOf(item.get(String(id)));
    const it = {
      name: t.name,
      quality: QUALITY[t.quality] ?? null,
      icon: t.icon || null,
      item_level: Number((html.match(/<!--ilvl-->(\d+)/) || [])[1]) || null,
      ...(k.slot ? { slot: k.slot } : {}),
      ...(k.type ? { type: k.type } : {}),
      category: k.category,
      ...(madeIds.has(id) ? parseTooltip(html) : {}),
    };
    if (/^(Plans|Schematic|Pattern|Formula|Recipe|Manual): /.test(t.name)) {
      // The plan's own part of the tooltip ends where the taught item's starts
      const own = text(html.split(/<br \/><span class="q\d"><a href="\/forever\/item=/)[0]);
      const skill = own.match(/Requires [A-Za-z ]+ \((\d+)\)/);
      const spec = own.match(/\nRequires (Armorsmith|Weaponsmith|Master Swordsmith|Master Hammersmith|Master Axesmith)\b/);
      const by = own.match(/Dropped by: ([^\n]+?)(?=Drop Chance|$|\n)/);
      const pct = own.match(/Drop Chance: ([\d.]+)%/);
      // Hand-written lines between "Requires ..." and "Use:", such as a reputation note
      const note = own.split('\n').map((s) => s.trim()).filter((s) => s && !/^(Requires|Use:|Item Level|Binds|Unique|Sell Price|Dropped by|Drop Chance|Plans:|Max Stack)/.test(s) && s !== t.name);
      Object.assign(it, {
        required_skill: skill ? Number(skill[1]) : Number(sparseOf.get(String(id))?.RequiredSkillRank) || null,
        ...(spec ? { requires_spec: spec[1] } : {}),
        dropped_by: by ? { npc: by[1].trim(), drop_chance_pct: pct ? Number(pct[1]) : null } : null,
        ...(note.length ? { note: note.join(' ') } : {}),
      });
    }
    items[id] = it;
    if (t.icon) icons[id] = t.icon;
  });

  // In Forever: Forever's own recipes (spell IDs from 1230000) and Classic recipes (below 400000) whose
  // created item is on Wowhead Forever and, when they are taught by plans, at least one plan is.
  // Spells 400000-1229999 are Season of Discovery recipes the Forever client still carries.
  const inForever = (r) => {
    if (r.spell_id >= 400000 && r.spell_id < 1230000) return false;
    if (!items[r.creates.item_id]) return false;
    return !r.plans.length || r.plans.some((p) => items[p]);
  };
  const dropped = recipes.filter((r) => !inForever(r));
  recipes = recipes.filter(inForever);
  for (const r of recipes) {
    r.plans = r.plans.filter((p) => items[p]);
    r.learned = r.learned || (r.plans.length ? 'plans' : 'trainer');
    if (r.learned === 'plans') r.required_skill = Math.min(...r.plans.map((p) => items[p].required_skill || Infinity)) || r.required_skill;
    if (r.required_skill === Infinity) r.required_skill = null;
  }
  recipes.sort((a, b) => a.skill_up.yellow - b.skill_up.yellow || a.name.localeCompare(b.name));
  // Keep only the items the kept recipes need, in ID order
  const keep = new Set(recipes.flatMap((r) => [r.creates.item_id, ...r.reagents.map((x) => x.item_id), ...r.plans]));
  d.items = Object.fromEntries(Object.entries(items).filter(([id]) => keep.has(Number(id))).sort(([a], [b]) => a - b));
  d.recipes = recipes;
  // Classic recipes left out because Wowhead Forever does not know their plans (or item): listed, so the
  // page can say so. Season of Discovery recipes are only counted.
  const classicOut = dropped.filter((r) => r.spell_id < 400000).map((r) => ({ spell_id: r.spell_id, name: r.name, plan_item_ids: r.plans }));
  d.client = { build, source: 'WoW Forever client tables on wago.tools', season_of_discovery_left_out: dropped.length - classicOut.length, classic_left_out: classicOut };
  d.fetched = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(file, JSON.stringify(d, null, 2).replace(/\{\n\s+"item_id": (\d+),\n\s+"count": (\d+)\n\s+\}/g, '{ "item_id": $1, "count": $2 }') + '\n');
  console.log(`${prof}: ${recipes.length} recipes (${recipes.filter((r) => r.new_in_forever).length} new in Forever), ${Object.keys(d.items).length} items; ${dropped.length} client recipes left out`);
}

(async () => {
  const build = buildArg || await latestBuild();
  const icons = JSON.parse(fs.readFileSync(ICON_MAP, 'utf8'));
  for (const prof of professions) {
    if (!SKILL_LINES[prof]) throw new Error(`unknown profession ${prof}; known: ${Object.keys(SKILL_LINES).join(', ')}`);
    await fetchProfession(prof, build, icons);
  }
  fs.writeFileSync(ICON_MAP, JSON.stringify(Object.fromEntries(Object.entries(icons).sort(([a], [b]) => a - b)), null, 2) + '\n');
  fs.mkdirSync(ICON_DIR, { recursive: true });
  const missing = [...new Set(Object.values(icons))].filter((i) => !fs.existsSync(path.join(ICON_DIR, i + '.jpg')));
  await pool(missing, async (icon) => {
    const img = await get(IMAGE(icon), 'buffer');
    if (img) fs.writeFileSync(path.join(ICON_DIR, icon + '.jpg'), img);
  });
  console.log(`Downloaded ${missing.length} icon images`);
})();
