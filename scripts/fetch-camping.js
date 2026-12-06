#!/usr/bin/env node
// Refresh research/camping/camping.json from the Wowhead Forever tooltip API.
// Usage: node scripts/fetch-camping.js
// Node's built-in fetch ignores HTTPS_PROXY; behind a proxy run it with NODE_USE_ENV_PROXY=1 (Node >= 22.21).
//
// Rewrites only `items`: for every camp item and blueprint the file names (campfires[], professions[].base and
// .upgrades[]) it stores name, icon, required skill, the "Use:" effect, the buff value by character level (the
// tooltip's [(L < 12 ? 12 : ...)] formula), the build cost and the blueprint's drop source. Hand-written fields
// are left alone. Icons are added to research/icons.json and downloaded to site/assets/icons/.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, 'research', 'camping', 'camping.json');
const ICON_MAP = path.join(ROOT, 'research', 'icons.json');
const ICON_DIR = path.join(ROOT, 'site', 'assets', 'icons');
const API = (id) => `https://nether.wowhead.com/forever/tooltip/item/${id}`;
const IMAGE = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;

async function get(url, as = 'json') {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'json' ? await res.json() : Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) { console.warn(`  failed ${url}: ${e.message}`); return null; }
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

const entities = (s) => s.replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// Comments first, then only real tags: the level formula contains a bare "<"
const text = (html) => entities(html.replace(/<!--.*?-->/gs, '').replace(/<br\s*\/?>/g, '\n').replace(/<\/?[a-zA-Z][^>]*>/g, ''));
const itemLinks = (html) => [...html.matchAll(/<a href="\/forever\/item=(\d+)[^"]*">([^<]+)<\/a>(?:&nbsp;\((\d+)\))?/g)]
  .map(([, id, name, n]) => ({ name: entities(name), item_id: Number(id), count: n ? Number(n) : 1 }));
const droppedBy = (t) => {
  const by = t.match(/Dropped by: ([^\n]+?)(?=Drop Chance|$|\n)/);
  const pct = t.match(/Drop Chance: ([\d.]+)%/);
  return by ? { npc: by[1].trim(), drop_chance_pct: pct ? Number(pct[1]) : null } : null;
};

// "[(L < 12 ? 12 : (L < 22 ? 20 : 90))]" -> [{ from: 1, to: 11, value: 12 }, { from: 12, to: 21, value: 20 }, { from: 22, to: 60, value: 90 }]
function scaling(formula) {
  const steps = [...formula.matchAll(/L < (\d+) \? (\d+)/g)].map(([, lt, v]) => ({ lt: Number(lt), value: Number(v) }));
  const last = Number((formula.match(/: (\d+)\s*\)+\]$/) || [])[1]);
  const out = [];
  let from = 1;
  for (const s of steps) { out.push({ from, to: s.lt - 1, value: s.value }); from = s.lt; }
  if (from <= 60) out.push({ from, to: 60, value: last });
  return out.filter((s) => s.from <= s.to);
}

async function item(id, icons) {
  const d = await get(API(id));
  if (!d || d.error) { console.warn(`  item ${id}: not found`); return null; }
  if (d.icon) icons[id] = d.icon;
  const html = d.tooltip.replace(/<!--pl\d+:\d+:\d+-->\d+/g, 'L');
  const t = text(html);
  const uses = [...t.matchAll(/Use: ([\s\S]*?)(?:\(\d+ (?:Hour|Min) Cooldown\)|$)/g)].map((m) => m[1]);
  let use = (uses[uses.length - 1] || '').replace(/\s+/g, ' ').trim();
  const formula = (use.match(/\[\(.*?\)+\s*\]/) || [])[0];
  const out = {
    name: d.name,
    icon: d.icon || null,
    required_skill: Number((t.match(/Requires [A-Za-z ]+ \((\d+)\)/) || [])[1]) || null,
    race: (t.match(/Requires any (Horde|Alliance) race/) || [])[1] || null,
    cooldown: (t.match(/\((\d+ (?:Hour|Min)) Cooldown\)/) || [])[1] || null,
  };
  if (formula) { out.scaling = scaling(formula); use = use.replace(formula, '{value}'); }
  out.effect = use.replace(/\s*Requires a (Campfire|Cooking Fire) nearby\.?/, '').replace(/\s*May be placed over .*?\./, '')
    .replace(/\s*All camping features share a cooldown of 1 hour\./, '').trim();
  out.needs = (use.match(/Requires an? (Campfire|Cooking Fire) nearby/) || [])[1] || null;
  out.replaces = (use.match(/May be placed over an? (.*?) to replace it/) || [])[1] || null;
  // A blueprint's tooltip embeds the placed item's; keep only what is the blueprint's own
  if (/^Blueprint: /.test(d.name)) {
    return {
      name: d.name, icon: out.icon, required_skill: out.required_skill,
      blueprint_source: droppedBy(t),
      build_reagents: itemLinks(d.tooltip.slice(d.tooltip.lastIndexOf('Requires'))),
    };
  }
  return out;
}

(async () => {
  const camp = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const icons = fs.existsSync(ICON_MAP) ? JSON.parse(fs.readFileSync(ICON_MAP, 'utf8')) : {};
  const ids = new Set();
  for (const c of camp.campfires) { ids.add(c.item_id); if (c.blueprint_item_id) ids.add(c.blueprint_item_id); }
  for (const p of camp.professions) {
    [].concat(p.base ?? []).forEach((id) => ids.add(id));
    for (const u of p.upgrades) { ids.add(u.item_id); ids.add(u.blueprint_item_id); }
  }
  const items = {};
  const queue = [...ids].sort((a, b) => a - b);
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) { const id = queue.shift(); const it = await item(id, icons); if (it) items[id] = it; }
  }));
  camp.items = Object.fromEntries(Object.entries(items).sort(([a], [b]) => a - b));
  camp.fetched = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(FILE, JSON.stringify(camp, null, 2) + '\n');
  console.log(`camping.json: ${Object.keys(items).length} of ${ids.size} items`);

  fs.writeFileSync(ICON_MAP, JSON.stringify(Object.fromEntries(Object.entries(icons).sort(([a], [b]) => a - b)), null, 2) + '\n');
  fs.mkdirSync(ICON_DIR, { recursive: true });
  const missing = [...new Set(Object.values(items).map((i) => i.icon).filter(Boolean))].filter((i) => !fs.existsSync(path.join(ICON_DIR, i + '.jpg')));
  for (const icon of missing) {
    const img = await get(IMAGE(icon), 'buffer');
    if (img) fs.writeFileSync(path.join(ICON_DIR, icon + '.jpg'), img);
  }
  console.log(`Downloaded ${missing.length} icon images`);
})();
