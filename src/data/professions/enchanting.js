// Enchanting pages from research/professions/enchanting.json, as JSON page models for src/pages/Doc.vue:
//   Enchanting   training, disenchanting, recipes by skill bracket, Forever formulas, materials, camp features
//   <Material>   e.g. Strange Dust: item infobox, which items it is disenchanted from, what makes and uses it
// Enchanting is a production profession with no nodes, so it has its own module; src/data/professions.js
// hands it the research file. Reagents owned by other professions (herbs, bars, cloth, ...) are linked only
// when some page with that title exists (another profession's material, or a dungeon item); otherwise they
// link to Wowhead. Materials whose name is already a dungeon item page get no page of their own.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('../research');
const { cap, article, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const newTag = (x) => (x?.new_in_forever ? [D.tag('New in Forever')] : []);

const KIND = {
  dust: ['dust', 'Dusts'], essence: ['essence', 'Essences'], shard: ['shard', 'Shards and crystals'],
  rod: ['enchanting rod', 'Rods'], oil: ['weapon oil', 'Oils'], wand: ['wand', 'Wands'],
  reagent: ['reagent', 'Other enchanting reagents'], crafted: ['crafted item', 'Crafted items (new in Forever)'],
};
// Skill brackets for the recipe tables: the four ranks
const BRACKETS = [
  { id: 'Apprentice', label: 'Apprentice (1–75)', from: 0, to: 75 },
  { id: 'Journeyman', label: 'Journeyman (76–150)', from: 76, to: 150 },
  { id: 'Expert', label: 'Expert (151–225)', from: 151, to: 225 },
  { id: 'Artisan', label: 'Artisan (226–300)', from: 226, to: 300 },
];

// Titles of pages that other sources write, so reagents can link to them. Read lazily: the dungeon pages are
// only needed to avoid title clashes and to link shared items.
let otherTitles = null;
function titlesElsewhere(self) {
  if (otherTitles) return otherTitles;
  otherTitles = new Set();
  const index = json('professions/index.json');
  for (const x of index.groups.flatMap((g) => g.professions)) {
    if (!x.file || x.name === self) continue;
    const f = json(`professions/${x.file}`);
    for (const m of f.materials || []) if (m.page !== false && m.name) otherTitles.add(m.name);
    for (const n of f.nodes || []) if (n.name) otherTitles.add(n.name);
  }
  return otherTitles;
}
let dungeonTitles = null;
function dungeonPages() {
  if (!dungeonTitles) dungeonTitles = new Set(require('../dungeons').pages().map((p) => p.title));
  return dungeonTitles;
}

function pages(p, withPages, index) {
  const P = p.profession;
  const out = [];
  const dungeon = dungeonPages();
  // Materials that get a page here: not ones whose title a dungeon item page already has
  const own = p.materials.filter((m) => !dungeon.has(m.name));
  const ownNames = new Set(own.map((m) => m.name));
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const linkable = (name) => ownNames.has(name) || dungeon.has(name) || titlesElsewhere(P).has(name);
  // An item: icon when we have it, wiki link when a page exists, else a Wowhead link
  const itemSegs = (id, name) => {
    const m = mat.get(id);
    const n = m?.name || name || `item ${id}`;
    const cls = m ? 'q-' + (m.quality || 'common') : null;
    return [...iconSeg(m?.icon), linkable(n) ? D.link(n, cls) : D.ext(wowhead('item', id), n)];
  };
  const counted = (r) => [...itemSegs(r.item_id, r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])];
  const formula = new Map((p.formulas || []).map((f) => [f.spell_id, f]));

  // Where a recipe comes from: a Forever formula item, or the Classic trainer list
  const sourceOf = (r) => {
    const f = formula.get(r.spell_id);
    if (f) {
      const how = f.reputation ? [`, ${f.reputation}`]
        : f.dropped_by ? [`, dropped by ${f.dropped_by.npc}${f.dropped_by.drop_chance_pct != null ? ` (${f.dropped_by.drop_chance_pct}%)` : ''}`] : [];
      return [D.ext(wowhead('item', f.item_id), f.name), ...how];
    }
    return [r.source_note || D.unknown('not researched')];
  };
  const resultOf = (r) => (r.creates ? counted({ ...r.creates, count: r.creates.count || 1 }) : [r.description || D.unknown()]);
  const recipeRow = (r) => [
    D.cell([...iconSeg(r.icon), D.ext(wowhead('spell', r.spell_id), r.name), ...newTag(r)]),
    D.cell(D.val(r.required_skill), 'num'),
    D.cell([...(r.reagents?.length ? D.join(r.reagents.map(counted)) : [D.unknown()]), ...toolSegs(r)]),
    D.cell(resultOf(r)),
    D.cell(sourceOf(r)),
  ];
  // The rod (or other tool) a recipe needs, after its reagents
  const byName = new Map(p.materials.map((m) => [m.name, m]));
  const toolSegs = (r) => (r.tools?.length ? ['; tool: ', ...D.join(r.tools.map((t) => (byName.has(t) ? itemSegs(byName.get(t).item_id) : [t])))] : []);
  const RECIPE_HEAD = ['Recipe', 'Skill', 'Reagents', 'Result', 'Source'];
  const bySkill = (a, b) => (a.required_skill ?? 999) - (b.required_skill ?? 999) || a.name.localeCompare(b.name);

  // ----- Material pages -----
  const madeBy = (id) => p.recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => p.recipes.filter((r) => r.reagents?.some((x) => x.item_id === id)).sort(bySkill);
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  const kindWord = (m) => KIND[m.kind]?.[0] || m.kind;
  for (const m of own) {
    const q = m.quality || 'common';
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const de = m.disenchant;
    const sections = [];
    if (de) {
      sections.push(D.section('Disenchanting', 'Disenchanting', [
        { p: [`${m.name} comes from disenchanting ${de.from}.`, de.skill != null ? ` Disenchanting them needs at least ${P} ${de.skill}.` : ''] },
        { p: [p.disenchanting.basis] },
      ]));
    }
    if (made.length) sections.push(D.section('Created_by', 'Created by', [D.table(RECIPE_HEAD, made.sort(bySkill).map(recipeRow))]));
    if (m.dropped_by) sections.push(D.section('Drops', 'Dropped by', [{ p: [`Wowhead also lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]));
    if (used.length || camp.length) {
      sections.push(D.section('Used_for', `Used in ${P}`, [
        used.length && { p: [`${used.length} ${P} recipe${used.length > 1 ? 's use' : ' uses'} it.`] },
        used.length && D.table(RECIPE_HEAD, used.map(recipeRow)),
        camp.length && { p: ['Camp features built with it:'] },
        camp.length && { ul: camp.map((c) => [D.link(P), ' camp: ', D.b(c.name), ' needs ', ...D.join(c.build_reagents.map(counted))]) },
      ]));
    }
    const how = made.length ? [' It is made with ', D.link(P), ' by ', ...D.andList(made.map((r) => [r.name])), '.']
      : de ? [' It comes from disenchanting items with ', D.link(P), '.'] : [];
    out.push({
      title: m.name,
      component: Doc(),
      props: {
        title: m.name, tab: 'Item',
        infobox: {
          name: m.name,
          image: { cls: `item-icon${q === 'poor' || q === 'common' ? '' : ' q-border-' + q}`, label: `${m.name} icon`, src: m.icon ? `/assets/icons/${m.icon}.jpg` : null },
          rows: [
            { th: 'Quality', segs: m.quality ? [D.q(q, cap(q))] : [D.unknown()] },
            { th: 'Type', segs: [cap(kindWord(m))] },
            { th: 'Item level', segs: D.val(m.item_level) },
            { th: 'Max stack', segs: D.val(m.max_stack) },
            { th: 'Sell price', segs: D.val(m.sell_price) },
            { th: 'Profession', segs: [D.link(P)] },
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [
          D.b(m.name), ` is ${article(m.quality || kindWord(m))} `, ...(m.quality ? [D.q(q, q), ' '] : []),
          m.kind === 'crafted' ? `item made with ${P}.` : `${P.toLowerCase()} ${kindWord(m)}.`, ...(m.new_in_forever ? [' It is new in WoW Forever.'] : []), ...how,
          ...(m.note ? [' ' + m.note] : []),
        ] }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const recipes = [...p.recipes].sort(bySkill);
  const newCount = recipes.filter((r) => r.new_in_forever).length;
  const unknownSkill = recipes.filter((r) => r.required_skill == null);
  const de = p.disenchanting;
  const matTable = (ms) => D.table(['Item', 'Item level', 'Sells for', 'Source'], ms.map((m) => [
    D.cell(itemSegs(m.item_id, m.name).concat(newTag(m))), D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
    D.cell(madeBy(m.item_id).length ? [madeBy(m.item_id).map((r) => r.name).join(', ')] : m.disenchant ? [`Disenchanting ${m.disenchant.from}`] : [m.source_note || '–']),
  ]));
  out.push({
    title: P,
    component: Doc(),
    props: {
      title: P, tab: 'Profession',
      infobox: {
        name: P,
        image: { cls: 'item-icon', label: `${P} icon`, src: iconExists(p.icon) ? `/assets/icons/${p.icon}.jpg` : null },
        rows: [
          { th: 'Type', segs: [`${cap(p.kind)} profession`] },
          { th: 'Maximum skill', segs: [String(p.ranks[p.ranks.length - 1].max_skill)] },
          { th: 'Tool', segs: D.join(p.tools.map((t) => itemSegs(t.item_id, t.name))) },
          { th: 'Recipes', segs: [`${recipes.length} (${newCount} new in Forever)`] },
          { th: 'Gathered from', segs: ['Disenchanting'] },
          { th: 'Camp features', segs: [idx.camp ? idx.camp.join(', ') : '–'] },
        ],
      },
      intro: [
        { p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] },
        { p: [p.forever_summary] },
      ],
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from an ${P.toLowerCase()} trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note] },
          { ul: [
            ...p.tools.map((t) => [...itemSegs(t.item_id, t.name), `: ${t.note}`]),
            ...p.abilities.map((a) => [D.b(a.name), ' (', D.ext(wowhead('spell', a.spell_id), `spell ${a.spell_id}`), `): ${a.note}`]),
          ] },
        ]),
        D.section('Disenchanting', 'Disenchanting', [
          { p: [de.intro] },
          D.table(['Item level', 'Skill', 'Uncommon (green) items give', 'Rare (blue) items give', 'Epic items give'], de.table.map((row) => [
            D.cell([row.item_levels], 'num'), D.cell(D.val(row.skill), 'num'),
            D.cell(D.join(row.uncommon.map((id) => itemSegs(id)))), D.cell(row.rare.length ? D.join(row.rare.map((id) => itemSegs(id))) : ['–']),
            D.cell(row.epic?.length ? D.join(row.epic.map((id) => itemSegs(id))) : ['–']),
          ])),
          { p: [de.basis] },
          { p: [de.forever_note] },
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [p.recipes_intro] },
          { p: [`${recipes.length} recipes are listed, ${newCount} of them new in Forever (tagged). Recipes are sorted by the skill they need; the colour bar under each bracket heading is not shown because skill-up colours have not been confirmed for Forever.`] },
          ...BRACKETS.flatMap((b) => {
            const rs = recipes.filter((r) => r.required_skill != null && r.required_skill >= b.from && r.required_skill <= b.to);
            return rs.length ? [{ h3: [b.label], id: b.id }, D.table(RECIPE_HEAD, rs.map(recipeRow))] : [];
          }),
          ...(unknownSkill.length ? [
            { h3: ['Skill not known yet'], id: 'Skill_unknown' },
            { p: [p.unknown_skill_note] },
            D.table(RECIPE_HEAD, unknownSkill.map(recipeRow)),
          ] : []),
        ]),
        D.section('Formulas', 'Forever formulas', [
          { p: [p.formulas_intro] },
          D.table(['Formula', 'Requires', 'Teaches', 'How to get'], [...p.formulas].sort((a, b) => a.required_skill - b.required_skill || a.name.localeCompare(b.name)).map((f) => [
            D.cell([D.ext(wowhead('item', f.item_id), f.name)]),
            D.cell([...D.val(f.required_skill), ...(f.reputation ? [`, ${f.reputation}`] : [])], 'num'),
            D.cell([D.ext(wowhead('spell', f.spell_id), f.teaches || f.spell_id)]),
            D.cell(f.dropped_by ? [`Dropped by ${f.dropped_by.npc}${f.dropped_by.drop_chance_pct != null ? ` (${f.dropped_by.drop_chance_pct}%)` : ''}`] : [f.source_note || D.unknown('not on the tooltip')]),
          ])),
        ]),
        D.section('Enchant_scrolls', 'Enchant scrolls (PTR only)', [{ p: [p.enchant_scrolls.note] }]),
        D.section('Materials', 'Materials', [
          ...Object.keys(KIND).filter((k) => p.materials.some((m) => m.kind === k)).flatMap((k) => [
            { h3: [KIND[k][1]], id: KIND[k][1].replace(/ /g, '_') },
            matTable(p.materials.filter((m) => m.kind === k)),
          ]),
          p.materials_note && { p: [p.materials_note] },
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: `, ...(c.blueprint_source ? [`dropped by ${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown('drop source not on Wowhead yet')])]
              : ['Learned with the profession']),
          ])),
          ...(p.camp_notes || []).map((n) => ({ p: [n] })),
        ]),
        D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
        D.section('Research_notes', 'Research notes', [
          ...(p.conflicts.length ? [{ p: ['Where sources disagree:'] }, { ul: p.conflicts.map((c) => [c]) }] : [{ p: ['No sources disagreed.'] }]),
          { p: ['Not researched yet:'] }, { ul: p.gaps.map((g) => [g]) },
        ]),
        D.section('Sources', 'Sources', [{ ul: p.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [` – ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  });
  return out;
}

module.exports = { pages };
