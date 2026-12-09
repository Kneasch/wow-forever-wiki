// Alchemy pages from research/professions/alchemy.json, as JSON page models for src/pages/Doc.vue:
//   Alchemy      training, recipe tables by rank (skill, skill-up levels, reagents, result, how it is learned),
//                transmutes and their cooldowns, camp features, materials, research notes
//   <Item>       one page per crafted item and per Alchemy-owned reagent (vials, Lich's Index Finger): infobox,
//                tooltip, the recipes that make it and the Alchemy recipes and camp features that use it
// Items whose page belongs to another profession or source (Gold Bar is Mining's, dyes are Tailoring's) have
// page: false in the research file. Reagents are linked only when a page with their title exists: an item of
// this file, or a material or node of another profession research file (so links appear when that profession is
// written). Production professions differ enough from the gathering ones (no nodes, many recipes, explicit
// skill-up levels from the client) that this module renders Alchemy instead of profession() in ../professions.js.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('../research');
const { cap, article, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const newTag = (x) => (x?.new_in_forever ? [D.tag('New in Forever')] : []);

// Recipe tables, one per rank: a recipe goes under the rank whose skill range holds its required skill
// (or, when that is not known, its yellow level)
const BRACKETS = [['Apprentice', 1, 74], ['Journeyman', 75, 149], ['Expert', 150, 224], ['Artisan', 225, 300]];
const KIND_WORD = {
  potion: 'potion', elixir: 'elixir', flask: 'flask', draught: 'draught', oil: 'oil', dye: 'dye', bar: 'metal bar',
  elemental: 'elemental reagent', vial: 'vial', reagent: 'reagent', catalyst: 'catalyst', tool: 'tool', trinket: 'trinket',
  'quest item': 'quest item',
};
const MATERIAL_TABLES = [
  ['Vials', ['vial']],
  ['Other reagents', ['catalyst', 'reagent']],
  ['Transmute results', ['bar', 'elemental']],
];
const BASIS_MARK = { classic: '*', null: '' };

// Titles of pages that exist: this file's items plus every other profession file's materials and nodes
function knownTitles(index, own) {
  const titles = new Set(own);
  for (const p of index.groups.flatMap((g) => g.professions)) {
    titles.add(p.name);
    if (!p.file || p.name === 'Alchemy') continue;
    let f;
    try { f = json(`professions/${p.file}`); } catch { continue; }
    for (const m of f.materials || []) if (m.page !== false && m.name) titles.add(m.name);
    for (const n of f.nodes || []) if (n.name) titles.add(n.name);
  }
  return titles;
}

function profession(p, withPages, index) {
  const P = p.profession;
  const out = [];
  const icons = json('icons.json');
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const own = p.materials.filter((m) => m.page !== false);
  const titles = knownTitles(index, own.map((m) => m.name));
  // Recipe items that are already dungeon item pages
  for (const r of p.recipes) for (const ri of r.recipe_items) if (ri.has_page) titles.add(ri.name);

  const itemIcon = (id) => mat.get(id)?.icon || icons[id] || null;
  const qualityOf = (id) => mat.get(id)?.quality || null;
  // An item by name: icon, linked when a page has its title, coloured by quality when known
  const itemSeg = (id, name) => {
    const q = qualityOf(id);
    const label = titles.has(name) ? D.link(name, q ? 'q-' + q : null) : q ? D.q(q, name) : name;
    return [...iconSeg(itemIcon(id)), label];
  };
  const counted = (x) => [...itemSeg(x.item_id, x.name), ...(x.count > 1 ? [` ×${x.count}`] : [])];
  const reagents = (r) => D.join(r.reagents.map(counted));
  const levels = (r) => (r.skill_levels ? [`${r.skill_levels.yellow} / ${r.skill_levels.green} / ${r.skill_levels.grey}`] : [D.unknown()]);
  const skill = (r) => (r.required_skill == null ? [D.unknown()] : [String(r.required_skill), ...(r.skill_basis === 'classic' ? ['*'] : [])]);

  // How a recipe is learned
  const source = (r) => {
    if (r.learned === 'profession') return ['Learned with ', D.link(P)];
    if (r.learned === 'trainer') return ['Trainer'];
    if (!r.recipe_items.length) return [D.unknown()];
    return D.join(r.recipe_items.map((ri) => {
      const how = [];
      if (ri.dropped_by) how.push(`dropped by ${ri.dropped_by.npc}${ri.dropped_by.drop_chance_pct != null ? ` (${ri.dropped_by.drop_chance_pct}%)` : ''}`);
      if (ri.reputation) how.push(ri.reputation.replace(/^Requires /, '').replace(/ with this faction\.$/, ' reputation').replace(/^You must be /, '').replace(/\.$/, ''));
      return [
        titles.has(ri.name) ? D.link(ri.name, ri.quality ? 'q-' + ri.quality : null) : D.ext(wowhead('item', ri.item_id), ri.name),
        ...(how.length ? [`: ${how.join('; ')}`] : []),
      ];
    }), '; ');
  };
  const needs = (r) => [
    ...(r.focus ? [`Needs ${article(r.focus)} ${r.focus} nearby. `] : []),
    ...(r.tools?.length ? [`Needs ${r.tools.join(', ')} in your bags. `] : []),
    ...(r.cooldown ? [`Cooldown: ${r.cooldown}.`] : []),
  ];
  const recipeName = (r) => [...iconSeg(itemIcon(r.creates?.item_id) || r.icon), r.name, ...newTag(r)];
  const RECIPE_HEAD = ['Recipe', 'Skill', 'Yellow / green / grey', 'Reagents', 'Creates', 'Learned from'];
  const recipeRow = (r) => [
    D.cell(recipeName(r)), D.cell(skill(r), 'num'), D.cell(levels(r), 'num'),
    D.cell([...reagents(r), ...(needs(r).length ? ['. ', ...needs(r)] : [])]),
    D.cell(r.creates ? counted(r.creates) : [D.unknown()]), D.cell(source(r)),
  ];
  const sortKey = (r) => (r.required_skill ?? r.skill_levels?.yellow ?? 0);
  const byKey = (a, b) => sortKey(a) - sortKey(b) || a.name.localeCompare(b.name);

  // ----- Item pages -----
  const madeBy = (id) => p.recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => p.recipes.filter((r) => r.reagents.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  const kindWord = (m) => KIND_WORD[m.kind] || m.kind;
  for (const m of own) {
    const q = m.quality || 'common';
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const first = made[0];
    const tooltip = [
      { cls: `tt-name q-${q}`, segs: [m.name] },
      m.item_level != null && { cls: 'tt-dim', segs: [`Item Level ${m.item_level}`] },
      m.required_level != null && { segs: [`Requires Level ${m.required_level}`] },
      m.use && { cls: 'tt-green', segs: [`Use: ${m.use}`] },
      m.flavor && { cls: 'tt-dim', segs: [`"${m.flavor}"`] },
      m.max_stack != null && { segs: [`Max Stack: ${m.max_stack}`] },
      m.sell_price && { segs: [`Sell Price: ${m.sell_price}`] },
    ].filter(Boolean);
    const sections = [
      D.section('Tooltip', 'Tooltip', [{ tooltip }]),
      made.length && D.section('Created_by', 'Created by', [D.table(RECIPE_HEAD, made.map(recipeRow))]),
      m.dropped_by && D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]),
      (used.length || camp.length) && D.section('Used_for', `Used in ${P}`, [
        used.length && D.table(RECIPE_HEAD, used.sort(byKey).map(recipeRow)),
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
            ...(m.required_level != null ? [{ th: 'Requires level', segs: [String(m.required_level)] }] : []),
            { th: 'Max stack', segs: D.val(m.max_stack) },
            { th: 'Sell price', segs: D.val(m.sell_price) },
            { th: 'Profession', segs: [D.link(P)] },
            ...(first ? [{ th: 'Skill', segs: [...skill(first)] }] : []),
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            ...(first ? [{ th: 'Recipe spell', segs: [D.ext(wowhead('spell', first.spell_id), first.spell_id)] }] : []),
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [
          D.b(m.name), ` is ${article(m.quality || kindWord(m))} `, ...(m.quality ? [D.q(q, q), ' '] : []), `${kindWord(m)}`,
          ...(first
            ? [' made with ', D.link(P), first.required_skill != null ? ` (skill ${first.required_skill}${first.skill_basis === 'classic' ? ', the Classic value' : ''})` : '', '.']
            : [' used in ', D.link(P), '.']),
          ...(m.new_in_forever || first?.new_in_forever ? [' It is new in WoW Forever.'] : []),
          ...(first?.classic_name ? [` In Classic this recipe was called ${first.classic_name}.`] : []),
          ...(first?.focus ? [` Brewing it needs ${article(first.focus)} ${first.focus} nearby${first.focus === 'Alchemy Lab' ? ', such as the ' : ''}`, ...(first.focus === 'Alchemy Lab' ? [D.b('Alchemy Laboratory'), ' camp feature'] : []), '.'] : []),
          ...(m.note ? [' ' + m.note] : []),
        ] }],
        toc: sections.length > 2,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const recipes = [...p.recipes].sort(byKey);
  const inBracket = (lo, hi) => recipes.filter((r) => sortKey(r) >= lo && sortKey(r) <= hi);
  const newRecipes = recipes.filter((r) => r.new_in_forever);
  const transmutes = recipes.filter((r) => r.category === 'transmute');
  const byFocus = (f) => recipes.filter((r) => r.focus === f);
  const renamed = recipes.filter((r) => r.classic_name);
  const matsOf = (kinds) => p.materials.filter((m) => kinds.includes(m.kind));
  const campRows = p.camp.map((c) => {
    const focus = { Fermenter: 'Fermenter', 'Alchemy Laboratory': 'Alchemy Lab' }[c.name];
    const uses = focus ? byFocus(focus) : [];
    return [
      D.cell([D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
      D.cell([c.effect_note || c.effect || D.unknown(), ...(uses.length ? [' Recipes that need it: ', ...D.andList(uses.map((r) => itemSeg(r.creates.item_id, r.creates.name))), '.'] : [])]),
      D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
      D.cell(c.kind === 'blueprint'
        ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
        : ['Learned with the profession']),
    ];
  });
  const counts = `${p.recipes.length} recipes, ${newRecipes.length} of them new in WoW Forever`;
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
          { th: 'Gathering partner', segs: withPages.has('Herbalism') ? [D.link('Herbalism')] : ['Herbalism'] },
          { th: 'Recipes', segs: [String(p.recipes.length)] },
          { th: 'New in Forever', segs: [String(newRecipes.length)] },
          { th: 'Camp features', segs: [p.camp.map((c) => c.name).join(', ')] },
        ],
      },
      intro: [
        { p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] },
        { p: [
          'WoW Forever adds new recipes at every rank: the Cleric\'s, Mageblood, Spirit and Spellblasting, Frenzy and Mender\'s lines, smog and slaying potions, reputation elixirs, four ',
          D.b('Flasks of Natural'), ' Accuracy, Aggression, Precision and Swiftness for Mount Hyjal, and ', D.b('Transmute: Legionite'),
          ' (Heavy Thorium Bar and Fel Crystal into a ', D.link('Legionite Bar'), ' for Blacksmithing). It also renames many Classic elixirs and replaces the healing potions with Discolored Healing Potions. ',
          'Camp features add a ', D.b('Fermenter'), ' and an ', D.b('Alchemy Laboratory'), '.',
        ] },
      ],
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from an alchemy trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note] },
          { h3: ['Specialisations'], id: 'Specialisations' },
          { p: [p.specialisations_note] },
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [`${counts}. Every recipe below is in the Forever client's Alchemy skill line and on Wowhead Forever. The skill column is the skill needed to learn it: from the recipe item when one teaches it, otherwise from the client; values marked * are the Classic trainer values, not yet confirmed for Forever. Yellow / green / grey are the skill levels where the recipe stops being orange, yellow and green (from the client). ${p.skill_up_rule}`] },
          { key: 'skill' },
          ...BRACKETS.flatMap(([rank, lo, hi]) => {
            const rs = inBracket(lo, hi === 300 ? Infinity : hi);
            return rs.length ? [{ h3: [`${rank} (${lo}–${hi})`], id: rank }, D.table(RECIPE_HEAD, rs.map(recipeRow))] : [];
          }),
        ]),
        D.section('New_in_Forever', 'New in Forever', [
          { p: [`${newRecipes.length} recipes are new in WoW Forever (spell IDs from 1240000). Most are taught by recipe items that drop from mobs or need reputation; reputation recipe items give the standing but not the faction on their tooltips.`] },
          { ul: newRecipes.map((r) => [...itemSeg(r.creates.item_id, r.creates.name), ` (${r.required_skill ?? '?'})`, ...(r.recipe_items.length ? [': ', ...source(r)] : r.learned === 'trainer' ? [': trainer'] : [])]) },
          renamed.length && { p: ['Renamed from Classic (same spell, new name):'] },
          renamed.length && { ul: renamed.map((r) => [...itemSeg(r.creates.item_id, r.creates.name), ` was ${r.classic_name}`]) },
        ]),
        D.section('Transmutes', 'Transmutes', [
          { p: [
            'Transmutes need a ', ...itemSeg(9149, "Philosopher's Stone"), ' in your bags. Every transmute except Iron to Gold and Mithril to Truesilver shares one cooldown (the Forever client puts them in the category "Transmute - Alchemy"), so using one starts the cooldown for all of them. Iron to Gold and Mithril to Truesilver have their own 1 hour cooldown.',
          ] },
          D.table(['Transmute', 'Skill', 'Reagents', 'Creates', 'Cooldown'], transmutes.map((r) => [
            D.cell(recipeName(r)), D.cell(skill(r), 'num'), D.cell(reagents(r)), D.cell(counted(r.creates)), D.cell([r.cooldown || '–']),
          ])),
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features. The Fermenter and the Alchemy Laboratory are what some recipes need nearby (the client\'s "Fermenter" and "Alchemy Lab" objects).'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], campRows),
        ]),
        D.section('Materials', 'Materials', [
          { p: ['Herbs come from ', withPages.has('Herbalism') ? D.link('Herbalism') : 'Herbalism', '; bars from ', withPages.has('Mining') ? D.link('Mining') : 'Mining', '. Items that Alchemy makes or that only alchemists use:'] },
          ...MATERIAL_TABLES.flatMap(([label, kinds]) => {
            const ms = matsOf(kinds);
            return ms.length ? [{ h3: [label], id: label.replace(/ /g, '_') }, D.table(['Item', 'Item level', 'Sells for', 'Source'], ms.map((m) => [
              D.cell([...itemSeg(m.item_id, m.name), ...newTag(m)]), D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
              D.cell(madeBy(m.item_id).length ? madeBy(m.item_id).map((r) => r.name).join(', ') : m.dropped_by ? [`Dropped by ${m.dropped_by.npc}`] : m.note ? [m.note] : ['–']),
            ]))] : [];
          }),
        ]),
        D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
        D.section('Research_notes', 'Research notes', [
          { p: ['How the data was put together:'] },
          { ul: Object.values(p.recipes_basis).map((t) => [t]) },
          ...(p.conflicts.length ? [{ p: ['Where sources disagree or Forever differs from Classic:'] }, { ul: p.conflicts.map((c) => [c]) }] : []),
          { p: ['Not researched yet:'] }, { ul: p.gaps.map((g) => [g]) },
        ]),
        D.section('Sources', 'Sources', [{ ul: p.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [` – ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  });
  return out;
}

module.exports = { pages: profession, profession };
