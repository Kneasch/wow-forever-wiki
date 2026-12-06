// The Camping page, from research/camping/camping.json: how campsites work, the three campfires, every
// profession's base camp feature with its buff by character level, the upgrades (Rock Garden, Greenhouse, ...)
// with what they add, their blueprints, drops and build costs, and Blizzard's patch notes about camping.
// Item fields come from the Wowhead Forever tooltip API (scripts/fetch-camping.js); the rest is hand-written.
const fs = require('fs');
const path = require('path');
const { json, ROOT, dungeonFiles } = require('./research');
const { patchSection } = require('./patch-notes');
const D = require('../lib/doc');

const wowhead = (id) => `https://www.wowhead.com/forever/item=${id}`;
const iconSeg = (name) => (name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg')) ? [D.icon(name)] : []);
const range = (s) => (s.length ? `${s[0].value}–${s[s.length - 1].value}` : '');
const levels = (s) => (s.from === s.to ? String(s.from) : `${s.from}–${s.to}`);

// "…sitting nearby to gain {value} increased Intellect, mutually exclusive with Arcane Intellect." ->
// { text: 'Increased Intellect' with {value} left in, exclusive: 'Arcane Intellect' }
function buffOf(it) {
  const m = it.effect.match(/nearby (?:to )?(.*?)(?:, mutually exclusive with (.*?))?\.(?: |$)/);
  if (!m) return null;
  const text = m[1].replace(/^gain /, '');
  return { text: text[0].toUpperCase() + text.slice(1), exclusive: m[2] || null };
}

// The Enchanted Lute's fixed extras, shortened for tables
const short = (t) => t.replace(/, (\d+) increase to all stats, and (\d+) increase to all resistances/, ' (and +$1 all stats, +$2 all resistances)');

function pages() {
  const c = json('camping/camping.json');
  const items = c.items || {};
  const it = (id) => items[id] || { name: `item ${id}`, effect: '' };

  // Link names that have a page; plain text otherwise (titles are read lazily: render.js requires this file)
  const { collectPages } = require('../build/render');
  const titles = new Set(collectPages({ sources: ['zones', 'professions', 'classes', 'dungeons', 'quests', 'riding'] }).map((p) => p.title));
  const name = (n) => (titles.has(n) ? [D.link(n)] : [n]);
  const bossDungeon = new Map();
  for (const f of dungeonFiles()) {
    const d = json(f);
    for (const b of d.bosses || []) if (!bossDungeon.has(b.name)) bossDungeon.set(b.name, d.dungeon);
  }
  const source = (bp) => {
    const s = bp.blueprint_source;
    if (!s) return [D.unknown('Drop source not on Wowhead yet')];
    const dungeon = bossDungeon.get(s.npc);
    return [...name(s.npc), ...(dungeon ? [' (', ...name(dungeon), ')'] : []), ...(s.drop_chance_pct != null ? [`, ${s.drop_chance_pct}%`] : [])];
  };
  const cost = (bp) => (bp.build_reagents?.length ? D.join(bp.build_reagents.map((r) => [...name(r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])])) : ['–']);
  const feature = (id) => [...iconSeg(it(id).icon), D.ext(wowhead(id), it(id).name)];
  const effectText = (x) => x.effect.replace('{value}', x.scaling ? range(x.scaling) : '');

  // ---- Campfires
  const fireRows = c.campfires.map((f) => {
    const x = it(f.item_id), bp = f.blueprint_item_id ? it(f.blueprint_item_id) : null;
    const slots = (x.effect.match(/up to (\d+) additional/) || [])[1];
    return [
      D.cell(feature(f.item_id)), D.cell([String(x.required_skill ?? '?')], 'num'), D.cell([slots ?? '?'], 'num'),
      D.cell(bp ? cost(bp) : [f.note ? 'Simple Wood' : '–']),
      D.cell(bp ? [`${bp.name}: `, ...source(bp)] : ['Learned with Cooking']),
    ];
  });

  // ---- Base features: one per profession (Tailoring has a banner per faction)
  const bases = c.professions.filter((p) => p.base != null).map((p) => ({ p, ids: [].concat(p.base) }));
  const baseRows = bases.map(({ p, ids }) => {
    const x = it(ids[0]), buff = buffOf(x);
    return [
      D.cell(name(p.profession)), D.cell(D.join(ids.map((id) => [...feature(id), ...(it(id).race ? [` (${it(id).race})`] : [])]), ' / ')),
      D.cell([buff ? short(buff.text.replace('{value}', x.scaling ? range(x.scaling) : '')) : effectText(x)]), D.cell(buff?.exclusive ? name(buff.exclusive) : ['–']),
    ];
  });
  // Buffs that scale with the character's level, as a level-by-level table
  const scaled = bases.map(({ ids }) => it(ids[0])).filter((x) => x.scaling);
  const valueAt = (x, lvl) => x.scaling.find((s) => lvl >= s.from && lvl <= s.to)?.value;
  const showLevels = [10, 20, 30, 40, 50, 60];
  const buffStat = (x) => short(buffOf(x)?.text || '').replace(/^(?:Regenerate )?\{value\} (?:increased )?/, '').replace(/^(.)/, (m) => m.toUpperCase());

  // ---- Upgrades, by profession
  const upgradeRows = c.professions.flatMap((p) => p.upgrades.map((u, i) => {
    const x = it(u.item_id), bp = it(u.blueprint_item_id);
    const what = [effectText(x), ...(u.benefit ? [' ', u.benefit] : [])];
    return [
      D.cell(i === 0 ? name(p.profession) : ['']), D.cell(feature(u.item_id)), D.cell([String(x.required_skill ?? '?')], 'num'),
      D.cell(what), D.cell(x.replaces ? [x.replaces] : ['–']), D.cell(cost(bp)), D.cell(source(bp)),
    ];
  }));

  const mining = c.professions.find((p) => p.profession === 'Mining');
  const rock = mining.upgrades[0], foundry = mining.upgrades[1];
  const patches = patchSection('Camping');

  // Forever's camping quests (Wowhead category -666). Zone quest files list them as related quests, so most have no
  // page of their own and link to Wowhead
  const { questTitles } = require('./quests');
  const qt = questTitles();
  const quests = json('quests/index.json').regions.flatMap((r) => r.zones.filter((z) => z.file))
    .flatMap((z) => { const f = json(`quests/${z.file}`); return [...f.quests, ...(f.related || [])]; })
    .filter((q) => q.category_id === -666);
  const questRows = [...new Map(quests.map((q) => [q.quest_id, q])).values()]
    .sort((a, b) => a.name.localeCompare(b.name) || String(a.side).localeCompare(String(b.side)))
    .map((q) => [
      D.cell(qt.has(q.quest_id) ? [D.link(qt.get(q.quest_id), null, q.name)] : [D.ext(`https://www.wowhead.com/forever/quest=${q.quest_id}`, q.name)]),
      D.cell(D.val(q.level), 'num'), D.cell(D.val(q.required_level), 'num'), D.cell([q.side || 'Both']),
    ]);
  const lodestone = it(mining.base);

  return [{
    title: 'Camping',
    component: require('../pages/Doc.vue'),
    props: {
      title: 'Camping', tab: 'Guide', toc: true,
      infobox: {
        name: 'Camping',
        image: { cls: 'item-icon', label: 'Campfire icon', src: '/assets/icons/inv_camelot_camping_welcomingcampfire.jpg' },
        rows: [
          { th: 'Campfires', segs: ['Basic, Journeyman, Expert'] },
          { th: 'Features per fire', segs: ['3 / 5 / 10'] },
          { th: 'Buff after', segs: ['1 min sitting nearby'] },
          { th: 'Feature cooldown', segs: ['1 hour, shared'] },
          { th: 'Camp features', segs: [String(bases.length + c.professions.reduce((n, p) => n + p.upgrades.length, 0))] },
          { th: 'New in', segs: [D.tag('New in Forever')] },
        ],
      },
      intro: [
        { p: [D.b('Camping'), ' is new in WoW Forever. Anyone can light a ', D.b('Campfire'), ' in the open world to make a campsite, and every profession adds its own ', D.b('camp feature'), ' to it. Sit by the fire for a minute and you get the buffs of every feature at the camp, such as attack power from a Lodestone or Intellect from an Incense Candle.'] },
        { p: ['Higher profession skill unlocks upgrades, learned from blueprints that drop from dungeon bosses. An upgrade keeps its base feature\'s buff and adds something useful: the ', D.b('Rock Garden'), ' grows a mining node in the camp, the ', D.b('Greenhouse'), ' grows herbs from seeds, the ', D.b('Repair Bot'), ' repairs gear, and the top features are crafting stations such as the Molten Foundry.'] },
      ],
      sections: [
        D.section('How_it_works', 'How camping works', [{ ul: c.rules.map((x) => [x]) }]),
        D.section('Campfires', 'Campfires', [
          { p: ['Cooking makes the fire. A bigger fire holds more camp features, so a group can stack more buffs.'] },
          D.table(['Campfire', 'Cooking', 'Features', 'Build cost', 'How to learn'], fireRows),
        ]),
        D.section('Base_features', 'Base features and their buffs', [
          { p: ['Every profession except Cooking has a base feature, learned from its trainer at skill 20. Each gives everyone sitting nearby a buff that copies a class buff and does not stack with it. Most buffs grow with your character level.'] },
          D.table(['Profession', 'Feature', 'Buff', 'Does not stack with'], baseRows),
          { h3: ['Buff by character level'], id: 'Buff_by_level' },
          D.table(['Feature', 'Buff', ...showLevels.map((l) => `Level ${l}`)], scaled.map((x) => [
            D.cell([...iconSeg(x.icon), x.name]), D.cell([buffStat(x)]),
            ...showLevels.map((l) => D.cell([String(valueAt(x, l) ?? '–')], 'num')),
          ])),
          { p: ['The values depend on character level (the tooltip formula uses it), and each feature steps up at its own levels; the table shows the value at every tenth level. ', c.camp_tent_note] },
        ]),
        D.section('Upgrades', 'Upgrades', [
          { p: ['Upgrades need a blueprint and materials each time you place one. They are placed over the base feature of the same profession and replace it, so you keep its buff. Blueprints drop from the bosses listed; the percentage is the drop chance on Wowhead.'] },
          D.table(['Profession', 'Feature', 'Skill', 'What it does', 'Replaces', 'Build cost', 'Blueprint drops from'], upgradeRows),
        ]),
        D.section('Rock_Garden', 'Example: Mining at camp', [
          { p: [`A miner first places a `, D.b('Lodestone'), ` (Mining ${lodestone.required_skill}), worth ${range(lodestone.scaling)} melee attack power to everyone at the fire, depending on their level.`] },
          { p: [`At Mining ${it(rock.item_id).required_skill} the `, D.b('Rock Garden'), ' replaces it. It keeps the attack power buff and grows a common mining node in the camp over time, so you can mine without leaving the fire. Build it from ', ...cost(it(rock.blueprint_item_id)), '. The blueprint drops from ', ...source(it(rock.blueprint_item_id)), '.'] },
          { p: [`At Mining ${it(foundry.item_id).required_skill} the `, D.b('Molten Foundry'), ' adds a smelting station for Forever\'s top recipes, again with the Lodestone buff. Its blueprint drops from ', ...source(it(foundry.blueprint_item_id)), '. See ', D.link('Mining'), ' for the recipes.'] },
        ]),
        questRows.length && D.section('Quests', 'Camping quests', [
          { p: ['Low-level quests teach camping: "The Great Outdoors" shows how to light a fire, and each "Camping 101" quest teaches one profession\'s feature. Fan guides say they can be skipped.', ...(new Set(quests.map((q) => q.side)).size === 1 ? [` Only the ${quests[0].side} quests are in the wiki's quest research so far.`] : [])] },
          D.table(['Quest', 'Level', 'Required level', 'Side'], questRows),
        ]),
        D.section('Related', 'Related', [{ ul: c.related.map((x) => [x]) }]),
        patches,
        D.section('Research_notes', 'Research notes', [
          { p: ['Where sources disagree:'] }, { ul: c.conflicts.map((x) => [x]) },
          { p: ['Not researched yet:'] }, { ul: c.gaps.map((x) => [x]) },
        ]),
        D.section('Sources', 'Sources', [{ ul: c.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [`: ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  }];
}

module.exports = { pages };
