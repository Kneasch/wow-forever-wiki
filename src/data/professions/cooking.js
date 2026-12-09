// Cooking pages from research/professions/cooking.json, as JSON page models for src/pages/Doc.vue.
// Cooking has no nodes, so it does not use the gathering-profession page in src/data/professions.js:
//   Cooking        training, recipes by skill bracket (reagents, result, how the recipe is learned),
//                  ingredients, dishes, camp features, research notes
//   <Ingredient>   e.g. Shiny Green Apple, Mystery Meat, Hyjal Berry Pulp: item infobox, what makes it, what uses it
//   <Dish>         e.g. Peace Tea: item infobox, effect, the recipe that makes it
// Fish are owned by Fishing and herbs by Herbalism: reagents link to their pages (when their research file
// exists) instead of getting pages here. Materials with `page: false` get no page (another page already has
// the title, or another profession owns the item).
// Hooked into src/data/professions.js by the `custom` map there.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('../research');
const { cap, article, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const newTag = (x) => (x?.new_in_forever ? [D.tag('New in Forever')] : []);

// Material kinds, in the order the profession page lists them
const KINDS = [
  { kind: 'meat', word: 'meat', plural: 'Meat and other animal parts' },
  { kind: 'fruit', word: 'fruit', plural: 'Fruit' },
  { kind: 'pulp', word: 'fruit pulp', plural: 'Fruit pulps' },
  { kind: 'ingredient', word: 'ingredient', plural: 'Spices and other ingredients' },
  { kind: 'dish', word: 'dish', plural: 'Dishes' },
];
const KIND = Object.fromEntries(KINDS.map((k) => [k.kind, k]));
const BRACKETS = [
  { id: 'Apprentice_recipes', label: 'Apprentice (1–75)', lo: 0, hi: 74 },
  { id: 'Journeyman_recipes', label: 'Journeyman (75–150)', lo: 75, hi: 149 },
  { id: 'Expert_recipes', label: 'Expert (150–225)', lo: 150, hi: 224 },
  { id: 'Artisan_recipes', label: 'Artisan (225–300)', lo: 225, hi: 300 },
];

// "Dropped by Frostmane Seer (4.95%)", "Trainer", "Vendor: ..."
function sourceSegs(r) {
  const s = r.source || {};
  const drop = r.recipe_item?.dropped_by;
  const parts = [];
  if (s.kind === 'trainer') parts.push('Trainer');
  else if (s.kind === 'drop' && drop) parts.push(`Drop: ${drop.npc}${drop.drop_chance_pct != null ? ` (${drop.drop_chance_pct}%)` : ''}`);
  else if (s.kind === 'reputation') parts.push(`Reputation${r.recipe_item?.reputation ? ` (${r.recipe_item.reputation})` : ''}`);
  else if (s.kind) parts.push(cap(s.kind));
  if (s.text) parts.push(parts.length ? `: ${s.text}` : s.text);
  if (!parts.length) return [D.unknown()];
  return [parts.join(''), ...(s.basis ? [' ', D.unknown(`(${s.basis})`)] : [])];
}

function cooking(p, withPages, index) {
  const P = p.profession;
  const out = [];
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const pageMat = (m) => m && m.page !== false;

  // Pages other professions write (fish, herbs, ores): link reagents to them by title
  const others = new Map();
  for (const x of index.groups.flatMap((g) => g.professions).filter((x) => x.file && x.name !== P)) {
    const f = json(`professions/${x.file}`);
    for (const m of f.materials || []) if (m.page !== false) others.set(m.item_id, { name: m.name, icon: m.icon, quality: m.quality });
  }
  const link = (id, name, icon) => {
    const m = mat.get(id);
    if (pageMat(m)) return [...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common'))];
    const o = others.get(id);
    if (o) return [...iconSeg(o.icon), D.link(o.name, 'q-' + (o.quality || 'common'))];
    return [...iconSeg(m?.icon || icon), D.ext(wowhead('item', id), m?.name || name || `item ${id}`)];
  };
  const counted = (r) => [...link(r.item_id, r.name, r.icon), ...(r.count > 1 ? [` ×${r.count}`] : [])];

  const recipes = [...p.recipes].sort((a, b) => (a.required_skill ?? 999) - (b.required_skill ?? 999) || a.name.localeCompare(b.name));
  const skillSegs = (r) => [...D.val(r.required_skill), ...(r.skill_basis === 'classic' ? ['*'] : [])];
  const recipeCell = (r) => [...iconSeg(mat.get(r.creates?.item_id)?.icon || r.icon), r.recipe_item_id ? D.ext(wowhead('item', r.recipe_item_id), r.name) : D.ext(wowhead('spell', r.spell_id), r.name), ...newTag(r)];
  const needsSegs = (r) => (r.needs ? [` (needs ${r.needs})`] : []);
  const recipeRow = (r) => [
    D.cell(recipeCell(r)), D.cell(skillSegs(r), 'num'),
    D.cell(r.reagents?.length ? [...D.join(r.reagents.map(counted)), ...needsSegs(r)] : [D.unknown()]),
    D.cell(r.creates ? counted(r.creates) : [D.unknown()]), D.cell(sourceSegs(r)),
  ];
  const HEAD = ['Recipe', 'Skill', 'Reagents', 'Creates', 'Learned from'];
  const madeBy = (id) => recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => recipes.filter((r) => r.reagents?.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));

  // ----- Ingredient and dish pages -----
  const itemImage = (m) => {
    const q = m.quality || 'common';
    return { cls: `item-icon${q === 'poor' || q === 'common' ? '' : ' q-border-' + q}`, label: `${m.name} icon`, src: iconExists(m.icon) ? `/assets/icons/${m.icon}.jpg` : null };
  };
  for (const m of p.materials.filter(pageMat)) {
    const k = KIND[m.kind] || { word: m.kind };
    const q = m.quality || 'common';
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const sections = [];
    if (m.effect) sections.push(D.section('Effect', 'Effect', [{ p: [m.effect] }]));
    if (made.length) sections.push(D.section('Created_by', 'Created by', [D.table(HEAD, made.map(recipeRow))]));
    if (m.dropped_by) {
      sections.push(D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}. The tooltip data names only one source.`] }]));
    }
    if (used.length || camp.length) {
      sections.push(D.section('Used_for', `Used in ${P}`, [
        used.length && D.table(HEAD, used.map(recipeRow)),
        camp.length && { p: ['Camp features built with it:'] },
        camp.length && { ul: camp.map((c) => [D.link(P), ' camp: ', D.b(c.name), ' needs ', ...D.join(c.build_reagents.map(counted))]) },
      ]));
    }
    const how = made.length ? [' It is made with ', D.link(P), '.'] : m.kind === 'dish' ? [] : [' It is used as a ', D.link(P), ' ingredient.'];
    out.push({
      title: m.name,
      component: Doc(),
      props: {
        title: m.name, tab: 'Item',
        infobox: {
          name: m.name,
          image: itemImage(m),
          rows: [
            { th: 'Quality', segs: m.quality ? [D.q(q, cap(q))] : [D.unknown()] },
            { th: 'Type', segs: [cap(k.word)] },
            { th: 'Item level', segs: D.val(m.item_level) },
            ...(m.required_level ? [{ th: 'Requires level', segs: [String(m.required_level)] }] : []),
            { th: 'Max stack', segs: D.val(m.max_stack) },
            { th: 'Sell price', segs: D.val(m.sell_price) },
            { th: 'Profession', segs: [D.link(P)] },
            { th: 'New in Forever', segs: [m.new_in_forever ? 'Yes' : 'No'] },
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [
          D.b(m.name), ` is ${article(m.quality || k.word)} `, ...(m.quality ? [D.q(q, q), ' '] : []), `${k.word}.`,
          ...(m.new_in_forever ? [' It is new in WoW Forever.'] : []), ...how, ...(m.note ? [' ' + m.note] : []),
        ] }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const newCount = recipes.filter((r) => r.new_in_forever).length;
  const bracketSections = BRACKETS.map((b) => {
    const rs = recipes.filter((r) => r.required_skill != null && r.required_skill >= b.lo && r.required_skill <= b.hi);
    return rs.length ? [{ h3: [b.label], id: b.id }, D.table(HEAD, rs.map(recipeRow))] : [];
  }).flat();
  const noSkill = recipes.filter((r) => r.required_skill == null);
  const byKind = (k) => p.materials.filter((m) => m.kind === k && m.kind !== 'dish');
  const usesOf = (m) => {
    const n = usedBy(m.item_id).length;
    return n ? [`${n} recipe${n > 1 ? 's' : ''}`] : campUses(m.item_id).length ? ['Camp features'] : ['–'];
  };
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
          { th: 'Uses', segs: idx.name ? [D.link('Fishing'), ', meat from beasts, vendor spices'] : ['–'] },
          { th: 'Recipes listed', segs: [String(recipes.length)] },
          { th: 'New in Forever', segs: [`${newCount} recipes`] },
          { th: 'Camp features', segs: [String(p.camp.length)] },
        ],
      },
      intro: [
        { p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] },
        p.intro_forever && { p: [p.intro_forever] },
      ].filter(Boolean),
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from a cooking trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note] },
          p.abilities.length && { ul: p.abilities.map((a) => [D.b(a.name), ' (', D.ext(wowhead('spell', a.spell_id), `spell ${a.spell_id}`), `): ${a.note}`]) },
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [p.recipes_intro] },
          ...bracketSections,
          noSkill.length && { h3: ['Skill not known'], id: 'Skill_not_known' },
          noSkill.length && D.table(HEAD, noSkill.map(recipeRow)),
          (p.recipes_unresearched || []).length && { p: ['Not yet confirmed on Wowhead:'] },
          (p.recipes_unresearched || []).length && { ul: p.recipes_unresearched.map((r) => [D.b(r.name), ` (${P} ${r.required_skill ?? '?'}): ${r.note}`]) },
        ]),
        D.section('Ingredients', 'Ingredients', [
          { p: [p.ingredients_intro] },
          ...KINDS.filter((k) => k.kind !== 'dish' && byKind(k.kind).length).flatMap((k) => [
            { h3: [k.plural], id: k.plural.replace(/ /g, '_') },
            D.table(['Item', 'Item level', 'Sells for', 'Used in'], byKind(k.kind).map((m) => [
              D.cell([...link(m.item_id), ...newTag(m)]), D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)), D.cell(usesOf(m)),
            ])),
          ]),
          p.ingredients_note && { p: [p.ingredients_note] },
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Cooking makes the campfire itself, and has more camp features than any other profession. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([...iconSeg(c.icon), D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
              : [c.learn_note || 'Learned with the profession']),
          ])),
          p.camp_note && { p: [p.camp_note] },
        ]),
        p.other_items.length && D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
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

module.exports = { cooking, pages: cooking };
