#!/usr/bin/env node
// Find gathering objects by reading object tooltips on the Wowhead Forever tooltip API over an ID range,
// and add them to research/professions/object-scan.json. The API has no search, so this is how new herb
// nodes, mining nodes, fishing pools and chests (and extra spawn sets of known ones) are found.
//
// Usage: NODE_USE_ENV_PROXY=1 node scripts/scan-objects.js <from> <to> [<from> <to> ...]
//   e.g. node scripts/scan-objects.js 5000 140000 145000 175000
// Keeps every object whose tooltip type is Herb, Mining Node, Fishing Pool, Fishing Node, Treasure or Chest,
// or that requires a profession. Objects already in the file are replaced, so a range can be read again.
// Progress is saved every 5,000 IDs, so an interrupted scan loses little. At most 6 requests at a time.
const fs = require('fs');
const path = require('path');

const FILE = path.join(__dirname, '..', 'research', 'professions', 'object-scan.json');
const API = (id) => `https://nether.wowhead.com/forever/tooltip/object/${id}`;
const TYPES = ['Herb', 'Mining Node', 'Fishing Pool', 'Fishing Node', 'Treasure', 'Chest'];
const PROFESSIONS = /Requires (Herbalism|Mining|Fishing|Skinning|Lockpicking|Engineering) \((\d+)\)/;

async function get(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 4) { console.warn(`  failed ${url}: ${e.message}`); return null; }
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

function save(scan) {
  scan.objects.sort((a, b) => a.object_id - b.object_id);
  scan.counts = Object.fromEntries([...['Herb', 'Mining Node', 'Fishing Pool', 'Chest'], 'other'].map((t) => [t, 0]));
  for (const o of scan.objects) scan.counts[t(o.type)] = (scan.counts[t(o.type)] || 0) + 1;
  fs.writeFileSync(FILE, JSON.stringify(scan, null, 2) + '\n');
}
const t = (type) => (['Herb', 'Mining Node', 'Fishing Pool', 'Chest'].includes(type) ? type : 'other');

(async () => {
  const args = process.argv.slice(2).map(Number);
  if (!args.length || args.length % 2 || args.some((n) => !Number.isInteger(n))) {
    console.error('Usage: node scripts/scan-objects.js <from> <to> [<from> <to> ...]');
    process.exit(1);
  }
  const scan = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const byId = new Map(scan.objects.map((o) => [o.object_id, o]));
  for (let i = 0; i < args.length; i += 2) {
    const [from, to] = [args[i], args[i + 1]];
    let next = from, done = 0, found = 0;
    const worker = async () => {
      while (next <= to) {
        const id = next++;
        const d = await get(API(id));
        if (++done % 5000 === 0) {
          scan.objects = [...byId.values()];
          save(scan);
          console.log(`  ${from}-${to}: ${done} read, ${found} found`);
        }
        if (!d || d.error || !d.tooltip) continue;
        const text = d.tooltip.replace(/<[^>]+>/g, '\n');
        const type = TYPES.find((x) => new RegExp(`\\n${x}\\n`).test(text)) || null;
        const req = text.match(PROFESSIONS);
        if (!type && !req) continue;
        const coords = Object.values(d.map?.coords || {}).flat();
        byId.set(id, {
          object_id: id, name: d.name, type: type || 'other', requires: req ? `${req[1]} ${req[2]}` : null,
          zone_id: d.map?.zone ?? null, spawn_count: coords.length || null,
        });
        found++;
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    scan.ranges_read = [...new Set([...(scan.ranges_read || []), `${from}-${to}`])];
    console.log(`${from}-${to}: ${found} objects`);
  }
  scan.objects = [...byId.values()];
  scan.scanned = new Date().toISOString().slice(0, 10);
  save(scan);
})();
