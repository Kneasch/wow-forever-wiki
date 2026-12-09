// Engineering pages from research/professions/engineering.json, as JSON page models for src/pages/Doc.vue:
//   Engineering   training, Gnomish/Goblin specialisations, Forever's SAF-T and EZ-Thro line, recipes by
//                 skill bracket (reagents, result, how it is learned), parts, camp features, research notes
//   <Part>        e.g. Bronze Tube: item infobox, the recipes that make it, the recipes and camp features that use it
// Production professions have no nodes, so this does not use the gathering layout in ../professions.js.
// Reagents owned by other professions (bars by Mining, cloth by Tailoring) are linked only when some page source
// already writes a page with that title (see knownTitles), so links never break before that profession is written.
// Field reference: research/professions/README.md. Data: scripts/fetch-professions.js and scripts/fetch-engineering.js.
const fs = require('fs');
const path = require('path');
const { json, ROOT, dungeonFiles } = require('../research');
const { cap, article, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const BRACKETS = [
  { rank: 'Apprentice', id: 'Apprentice', from: 1, to: 75 },
  { rank: 'Journeyman', id: 'Journeyman', from: 76, to: 150 },
  { rank: 'Expert', id: 'Expert', from: 151, to: 225 },
  { rank: 'Artisan', id: 'Artisan', from: 226, to: 300 },
];
const KIND_WORD = { part: 'engineering part', explosive: 'explosive', component: 'SAF-T / EZ-Thro component', reagent: 'crafting reagent', tool: 'tool' };
const SOURCE_WORD = { trainer: 'Trainer', schematic: 'Schematic', vendor: 'Vendor schematic', drop: 'Dropped schematic', quest: 'Quest', unknown: 'Unknown', starting: 'Learned with the profession' };

// Titles some other page source writes, so a reagent or result can link to them without a broken link:
// dungeon items, bosses and dungeons, and the materials and nodes of every profession that has a research file.
let titles;
function knownTitles(index) {
  if (titles) return titles;
  titles = new Set();
  for (const f of dungeonFiles()) {
    const d = json(f);
    if (d.dungeon) titles.add(d.dungeon);
    for (const b of d.bosses || []) titles.add(String(b.name).replace(/\s*\([^)]*\)$/, ''));
    for (const it of d.items || []) {
      if (it.name) titles.add(it.name);
      if (it.source && ['boss', 'rare', 'quest_item'].includes(it.source_type)) titles.add(it.source.replace(/\s*\((unspecified mob|per [^)]*)\)$/i, ''));
    }
  }
  for (const p of index.groups.flatMap((g) => g.professions).filter((x) => x.file)) {
    titles.add(p.name);
    const d = json(`professions/${p.file}`);
    for (const m of d.materials || []) if (m.page !== false && m.name) titles.add(m.name);
    for (const n of d.nodes || []) if (n.name) titles.add(n.name);
  }
  return titles;
}

function pages(p, withPages, index) {
  const P = p.profession;
  const known = knownTitles(index);
  const out = [];
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const icons = json('icons.json');
  // An item by ID: our own part (link), another page's title (link), else its name and a Wowhead link
  const itemSegs = (id, name, quality) => {
    const m = mat.get(id);
    if (m) return [...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common'))];
    const ic = iconSeg(icons[id]);
    if (name && known.has(name)) return [...ic, D.link(name, quality ? 'q-' + quality : null)];
    return [...ic, name ? D.ext(wowhead('item', id), name) : D.ext(wowhead('item', id), `item ${id}`)];
  };
  const counted = (r) => [...itemSegs(r.item_id, r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])];
  const recipes = [...p.recipes].sort((a, b) => (a.required_skill ?? 999) - (b.required_skill ?? 999) || String(a.name).localeCompare(b.name));
  const tags = (x) => [
    ...(x.new_in_forever ? [' ', D.tag('New in Forever')] : []),
    ...(x.specialisation ? [' ', D.tag(`${x.specialisation} only`)] : []),
  ];
  const sourceSegs = (r) => {
    const s = r.schematic;
    if (r.source === 'schematic' && s) {
      const how = s.dropped_by ? [` (dropped by ${s.dropped_by.npc}${s.dropped_by.drop_chance_pct != null ? `, ${s.dropped_by.drop_chance_pct}%` : ''})`]
        : r.source_note ? [` (${r.source_note})`] : [];
      return [D.ext(wowhead('item', r.schematic_item_id), s.name), ...how];
    }
    return [SOURCE_WORD[r.source] || cap(r.source || '?'), ...(r.source_note && r.source === 'quest' ? [` (${r.source_note})`] : [])];
  };
  const skillCell = (r) => D.cell([...D.val(r.required_skill), ...(r.skill_basis && !['schematic', 'forever_tooltip'].includes(r.skill_basis) ? ['*'] : [])], 'num',
    r.skill_basis ? `Skill from: ${p.skill_basis_text?.[r.skill_basis] || r.skill_basis}` : null);
  const recipeRow = (r, withSource = true) => [
    D.cell([...iconSeg(r.icon), D.ext(wowhead('spell', r.spell_id), r.name), ...tags(r)]),
    skillCell(r),
    D.cell(r.reagents?.length ? D.join(r.reagents.map(counted)) : [D.unknown()]),
    D.cell([...(r.creates ? counted(r.creates) : [D.unknown()])]),
    ...(withSource ? [D.cell(sourceSegs(r))] : []),
  ];
  const HEAD = ['Recipe', 'Skill', 'Reagents', 'Creates', 'Learned from'];

  // ----- Part pages -----
  const madeBy = (id) => recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => recipes.filter((r) => r.reagents?.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  const kindWord = (m) => KIND_WORD[m.kind] || m.kind;
  for (const m of p.materials.filter((x) => x.page !== false)) {
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const q = m.quality || 'common';
    const sections = [
      made.length && D.section('Created_by', 'Created by', [D.table(HEAD, made.map((r) => recipeRow(r)))]),
      m.dropped_by && D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]),
      (used.length || camp.length) && D.section('Used_for', `Used in ${P}`, [
        used.length && D.table(HEAD, used.map((r) => recipeRow(r))),
        camp.length && { p: ['Camp features built with it:'] },
        camp.length && { ul: camp.map((c) => [D.link(P), ' camp: ', D.b(c.name), ' needs ', ...D.join(c.build_reagents.map(counted))]) },
      ]),
    ].filter(Boolean);
    out.push({
      title: m.name,
      component: Doc(),
      props: {
        title: m.name, tab: 'Item',
        infobox: {
          name: m.name,
          image: { cls: `item-icon${q === 'poor' || q === 'common' ? '' : ' q-border-' + q}`, label: `${m.name} icon`, src: iconExists(m.icon) ? `/assets/icons/${m.icon}.jpg` : null },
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
          D.b(m.name), ` is ${article(m.quality || kindWord(m))} `, ...(m.quality ? [D.q(q, q), ' '] : []), `${kindWord(m)}.`,
          m.new_in_forever ? ' It is new in WoW Forever.' : '',
          made.length ? ` It is made with ${P} (${made.map((r) => `${r.name}, skill ${r.required_skill ?? '?'}`).join('; ')}).` : '',
          ...(m.note ? [' ' + m.note] : []),
        ].filter((s) => s !== '') }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const spec = p.specialisations;
  const forever = recipes.filter((r) => r.new_in_forever);
  const byKind = (k) => p.materials.filter((m) => m.kind === k);
  const PART_KINDS = [['part', 'Parts'], ['component', 'SAF-T and EZ-Thro components'], ['explosive', 'Blasting powders'], ['reagent', 'Other reagents']];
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
          { th: 'Tools', segs: p.tools.length ? D.join(p.tools.map((t) => itemSegs(t.item_id, t.name))) : ['–'] },
          { th: 'Uses', segs: D.join(['Mining', 'Skinning', 'Tailoring'].map((f) => (withPages.has(f) ? [D.link(f)] : [f]))) },
          { th: 'Specialisations', segs: spec ? [spec.list.map((s) => s.name).join(', ')] : ['–'] },
          { th: 'Recipes listed', segs: [String(recipes.length)] },
          { th: 'New in Forever', segs: [String(forever.length)] },
        ],
      },
      intro: [{ p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] }],
      toc: true,
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from an engineering trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`${i === 0 ? 1 : p.ranks[i - 1].max_skill + 1}–${r.max_skill}`], "num"),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note] },
          { ul: [
            ...p.tools.map((t) => [...itemSegs(t.item_id, t.name), `: ${t.note}`]),
            ...p.abilities.map((a) => [D.b(a.name), ...(a.spell_id ? [' (', D.ext(wowhead('spell', a.spell_id), `spell ${a.spell_id}`), ')'] : []), `: ${a.note}`]),
          ] },
        ]),
        spec && D.section('Specialisations', 'Gnomish and Goblin Engineering', [
          { p: [spec.intro] },
          D.table(['Specialisation', 'Focus', 'How to learn', 'Schematics only it can make'], spec.list.map((s) => [
            D.cell([D.b(s.name)]), D.cell([s.focus]), D.cell([s.how]), D.cell([s.exclusive.join(', ')]),
          ])),
          { ul: spec.notes.map((n) => [n]) },
          { p: [D.i(spec.basis)] },
        ]),
        D.section('New_in_Forever', 'New in Forever', [
          ...p.forever_notes.map((n) => ({ p: [n] })),
          D.table(['Recipe', 'Skill', 'Reagents', 'Creates', 'Learned from'], forever.map((r) => recipeRow(r))),
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [p.recipes_intro] },
          ...BRACKETS.flatMap((b) => {
            const rs = recipes.filter((r) => r.required_skill >= b.from && r.required_skill <= b.to);
            return rs.length ? [{ h3: [`${b.rank} (${b.from}–${b.to})`], id: b.id }, D.table(HEAD, rs.map((r) => recipeRow(r)))] : [];
          }),
          recipes.some((r) => r.required_skill == null || r.required_skill > 300) && { h3: ['Skill not known'], id: 'Skill_unknown' },
          recipes.some((r) => r.required_skill == null || r.required_skill > 300) && D.table(HEAD, recipes.filter((r) => r.required_skill == null || r.required_skill > 300).map((r) => recipeRow(r))),
          (p.recipes_unresearched || []).length && { p: ['Listed by warcraft.wiki.gg but not yet matched to a recipe on Wowhead:'] },
          (p.recipes_unresearched || []).length && { ul: p.recipes_unresearched.map((r) => [D.b(r.name), ` (${P} ${r.required_skill ?? '?'})${r.note ? ': ' + r.note : ''}`]) },
        ]),
        D.section('Parts', 'Parts and materials', [
          { p: [p.materials_note] },
          ...PART_KINDS.filter(([k]) => byKind(k).length).flatMap(([k, label]) => [
            { h3: [label], id: label.replace(/ /g, '_') },
            D.table(['Item', 'Item level', 'Sells for', 'Made by'], byKind(k).map((m) => [
              D.cell([...itemSegs(m.item_id), ...(m.new_in_forever ? [' ', D.tag('New in Forever')] : [])]),
              D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
              D.cell(madeBy(m.item_id).length ? [madeBy(m.item_id).map((r) => `${r.name} (${r.required_skill ?? '?'})`).join(', ')] : [m.dropped_by ? `Dropped by ${m.dropped_by.npc}` : '–']),
            ])),
          ]),
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
              : [c.learn_note || 'Learned with the profession']),
          ])),
          ...(p.camp_notes || []).map((n) => ({ p: [n] })),
        ]),
        p.other_items?.length && D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
        D.section('Research_notes', 'Research notes', [
          { p: ['Skill levels marked * are not from a Forever recipe item. Hover the number to see where it comes from.'] },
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
