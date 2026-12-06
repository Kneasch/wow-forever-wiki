#!/usr/bin/env node
// Refresh the talent trees for the Talent calculator from wowforevertalent.com.
// Usage: NODE_USE_ENV_PROXY=1 node scripts/fetch-talents.js [mage warlock ...]   (default: every class)
//
// Each class's calculator page (wowforevertalent.com/<class>/) carries its talent trees as the serialised props of its
// Astro island: for every talent its row, column, maximum rank, icon, each rank's text, its prerequisite and, for
// talents that teach a spell, the spell's cost line. This script decodes those props and writes
// research/talents/<class>.json, then downloads any missing icons to site/assets/icons/.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'research', 'talents');
const ICON_DIR = path.join(ROOT, 'site', 'assets', 'icons');
const CLASSES = ['druid', 'hunter', 'mage', 'paladin', 'priest', 'rogue', 'shaman', 'warlock', 'warrior'];
const PAGE = (c) => `https://wowforevertalent.com/${c}/`;
const IMAGE = (icon) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;

async function get(url, as = 'text') {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'text' ? await res.text() : Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) { console.warn(`  failed ${url}: ${e.message}`); return null; }
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
// Astro serialises props as [0, value] for plain values and [1, [...]] for arrays
function decode(v) {
  if (Array.isArray(v)) {
    if (v[0] === 0) return v.length > 1 ? decode(v[1]) : null;
    if (v[0] === 1) return v[1].map(decode);
    return null;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, decode(x)]));
  return v;
}

async function fetchClass(id) {
  const html = await get(PAGE(id));
  if (!html) throw new Error(`${id}: page not fetched`);
  const island = html.match(/<astro-island[^>]*component-url="[^"]*Calculator[^"]*"[^>]*>/);
  if (!island) throw new Error(`${id}: no calculator data on the page`);
  const props = decode(JSON.parse(unescape(island[0].match(/props="([^"]*)"/)[1])));
  const gc = props.gameClass;
  // Talent ids are "<tree>-<row>-<col>"; prerequisites name one, and are kept as the talent's name
  const names = new Map(gc.trees.flatMap((t) => t.talents.map((x) => [x.id, x.name])));
  return {
    class: gc.name,
    source: { name: 'wowforevertalent.com', url: PAGE(id), data_version: props.version, note: gc.source },
    trees: gc.trees.map((t) => ({
      name: t.name,
      icon: t.icon,
      talents: t.talents.filter((x) => !x.removed).map((x) => ({
        name: x.name,
        row: x.row,
        col: x.col,
        max: x.maxRank,
        icon: x.icon,
        ...(x.prerequisite ? { requires: names.get(x.prerequisite) } : {}),
        ...(x.cost ? { spell: x.cost } : {}),
        ranks: x.ranks.map((r) => r.text),
      })),
    })),
  };
}

(async () => {
  const which = process.argv.slice(2).length ? process.argv.slice(2) : CLASSES;
  fs.mkdirSync(DIR, { recursive: true });
  const icons = new Set();
  for (const id of which) {
    const data = await fetchClass(id);
    fs.writeFileSync(path.join(DIR, `${id}.json`), JSON.stringify(data, null, 2) + '\n');
    data.trees.forEach((t) => { icons.add(t.icon); t.talents.forEach((x) => icons.add(x.icon)); });
    console.log(`${data.class}: ${data.trees.map((t) => `${t.name} ${t.talents.length}`).join(', ')}`);
  }
  const missing = [...icons].filter((i) => i && !fs.existsSync(path.join(ICON_DIR, i + '.jpg')));
  for (const icon of missing) {
    const img = await get(IMAGE(icon), 'buffer');
    if (img) fs.writeFileSync(path.join(ICON_DIR, icon + '.jpg'), img);
    else console.warn(`  icon ${icon}: not downloaded`);
  }
  console.log(`Downloaded ${missing.length} icon images`);
})().catch((err) => { console.error(err); process.exit(1); });
