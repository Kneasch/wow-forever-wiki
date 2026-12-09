#!/usr/bin/env node
// Refresh the Engineering-only fields of research/professions/engineering.json from the Wowhead Forever tooltip API.
// Run it after scripts/fetch-professions.js, which refreshes the shared fields (recipe names, reagents, results,
// materials and camp features). Usage: NODE_USE_ENV_PROXY=1 node scripts/fetch-engineering.js
//   recipes[] with schematic_item_id  item tooltip  -> schematic { name, required_skill, dropped_by, sell_price },
//                                                      and required_skill (skill_basis "schematic")
//   recipes[]                         spell tooltip -> tools[] (names under "Tools:")  (the "Requires" lines on a spell tooltip belong to the item it makes, so they are not kept)
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'research', 'professions', 'engineering.json');
const API = (type, id) => `https://nether.wowhead.com/forever/tooltip/${type}/${id}`;

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 4) { console.warn(`  failed ${url}: ${e.message}`); return null; }
      await new Promise((r) => setTimeout(r, 1000 * attempt * attempt));
    }
  }
}
// At most 2 requests at a time: the API is shared with the other research scripts
async function pool(items, fn, n = 2) {
  const queue = [...items];
  await Promise.all(Array.from({ length: n }, async () => { while (queue.length) await fn(queue.shift()); }));
}
const text = (html) => html.replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const money = (html) => {
  const m = html.match(/whtt-sellprice">Sell Price:(.*?)<\/div>/);
  if (!m) return null;
  const parts = [...m[1].matchAll(/money(gold|silver|copper)">(\d+)/g)].map(([, u, v]) => v + u[0]);
  return parts.length ? parts.join(' ') : null;
};
const droppedBy = (html) => {
  const t = text(html);
  const by = t.match(/Dropped by: ([^\n]+?)(?=Drop Chance|$|\n)/);
  const pct = t.match(/Drop Chance: ([\d.]+)%/);
  return by ? { npc: by[1].trim(), drop_chance_pct: pct ? Number(pct[1]) : null } : null;
};

async function refreshSchematic(r) {
  const d = await get(API('item', r.schematic_item_id));
  if (!d || d.error) return console.warn(`  item ${r.schematic_item_id}: not found`);
  const skill = Number((text(d.tooltip).match(/Requires Engineering \((\d+)\)/) || [])[1]) || null;
  r.schematic = { name: d.name, required_skill: skill, dropped_by: droppedBy(d.tooltip), sell_price: money(d.tooltip) };
  if (skill != null) { r.required_skill = skill; r.skill_basis = 'schematic'; }
}

async function refreshSpell(r) {
  const d = await get(API('spell', r.spell_id));
  if (!d || d.error) return console.warn(`  spell ${r.spell_id}: not found`);
  const tools = (d.tooltip.match(/Tools:<br \/><div class="indent[^"]*">(.*?)<\/div>/s) || [])[1];
  r.tools = tools ? text(tools).split(/,\s*/).map((s) => s.trim()).filter(Boolean) : [];
}

(async () => {
  const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  await pool(data.recipes.filter((r) => r.schematic_item_id), refreshSchematic);
  await pool(data.recipes, refreshSpell);
  fs.writeFileSync(FILE, JSON.stringify(data, null, 2) + '\n');
  console.log(`engineering.json: ${data.recipes.length} recipes refreshed`);
})();
