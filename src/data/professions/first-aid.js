// First Aid pages from research/professions/first-aid.json, as page models for src/pages/Doc.vue:
//   First Aid      training, recipes by skill bracket, bandage and anti-venom tables, reagents, camp features
//   <Item>         one page per bandage, anti-venom and venom sac: use effect, created by, used in
// First Aid has no nodes, so it does not use the gathering-profession pages in src/data/professions.js.
// Cloth (Linen Cloth and so on) belongs to Tailoring: it is linked by name only when some profession's
// research file gives it a page, and never gets a page from here.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('../research');
const { cap, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const newTag = (x) => (x?.new_in_forever ? [D.tag('New in Forever')] : []);
const KIND_WORD = { bandage: 'bandage', 'anti-venom': 'anti-venom', poultice: 'poultice', tourniquet: 'tourniquet', reagent: 'reagent' };
// Products that cure an effect: one table each on the profession page
const CURES = [
  { kind: 'anti-venom', id: 'Anti-venoms', label: 'Anti-venoms', what: 'poisons', note: 'antivenom_note' },
  { kind: 'poultice', id: 'Poultices', label: 'Poultices', what: 'diseases', note: 'poultice_note' },
  { kind: 'tourniquet', id: 'Tourniquets', label: 'Tourniquets', what: 'bleeds', note: 'tourniquet_note' },
];
const BRACKETS = [
  { label: 'Apprentice (1–75)', id: 'Apprentice', max: 75 },
  { label: 'Journeyman (75–150)', id: 'Journeyman', max: 150 },
  { label: 'Expert (150–225)', id: 'Expert', max: 225 },
  { label: 'Artisan (225–300)', id: 'Artisan', max: 300 },
  { label: 'Skill not known', id: 'Unknown', max: null },
];
const BASIS = {
  item: 'from the recipe item tooltip',
  classic: 'Classic value, not confirmed for Forever',
  guides: 'from fan guides, not confirmed on Wowhead',
};

// Titles of every page the profession research files produce: material and node names, and the professions
// themselves. Reagents owned by another profession (cloth) are linked only when one of these has them.
function professionTitles(index) {
  const titles = new Set();
  for (const x of index.groups.flatMap((g) => g.professions).filter((x) => x.file)) {
    titles.add(x.name);
    const f = json(`professions/${x.file}`);
    for (const m of f.materials || []) if (m.page !== false) titles.add(m.name);
    for (const n of f.nodes || []) titles.add(n.name);
  }
  return titles;
}

function pages(p, withPages, index) {
  const P = p.profession;
  const out = [];
  const titles = professionTitles(index);
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const recipeItems = new Map((p.recipe_items || []).map((r) => [r.item_id, r]));
  // A reagent or result: our own material (with page), another profession's page, or plain text
  const itemSegs = (id, name) => {
    const m = mat.get(id);
    if (m) return [...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common'))];
    return titles.has(name) ? [D.link(name)] : [D.ext(wowhead('item', id), name ?? `item ${id}`)];
  };
  const counted = (r) => [...itemSegs(r.item_id, r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])];
  const recipes = [...p.recipes].sort((a, b) => (a.required_skill ?? 999) - (b.required_skill ?? 999) || a.name.localeCompare(b.name));
  const madeBy = (id) => recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => recipes.filter((r) => r.reagents?.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  const skillCell = (r) => D.cell([...D.val(r.required_skill), ...(r.skill_basis && r.skill_basis !== 'item' ? ['*'] : [])], 'num', BASIS[r.skill_basis]);
  const sourceSegs = (r) => {
    const s = r.source || {};
    if (s.type === 'trainer') return ['Trainer'];
    if (s.type === 'item') {
      const ri = recipeItems.get(s.item_id);
      return [...iconSeg(ri?.icon), D.ext(wowhead('item', s.item_id), ri?.name || `item ${s.item_id}`),
        ...(ri?.required_reputation ? [` (${ri.required_reputation})`] : []),
        ...(ri?.dropped_by ? [`, dropped by ${ri.dropped_by.npc}${ri.dropped_by.drop_chance_pct != null ? ` (${ri.dropped_by.drop_chance_pct}%)` : ''}`] : [])];
    }
    if (s.type === 'quest') return [`Quest${s.name ? `: ${s.name}` : ''}`];
    return [D.unknown(s.type === 'unknown' ? 'Not known (no recipe item found; probably the trainer)' : true)];
  };
  const recipeName = (r) => [...iconSeg(mat.get(r.creates?.item_id)?.icon || r.icon), D.ext(wowhead('spell', r.spell_id), r.name), ...newTag(r)];
  const RECIPE_HEAD = ['Recipe', 'Skill', 'Reagents', 'Creates', 'Learned from'];
  const recipeRow = (r) => [
    D.cell(recipeName(r)), skillCell(r),
    D.cell(r.reagents?.length ? D.join(r.reagents.map(counted)) : [D.unknown()]),
    D.cell(r.creates ? counted(r.creates) : [D.unknown()]),
    D.cell(sourceSegs(r)),
  ];
  // "Heals 1000 damage over 8 sec." -> { amount: 1000, secs: 8 }
  const heal = (m) => {
    const h = (m.use || '').match(/Heals (\d+) damage over (\d+) sec/);
    return h ? { amount: Number(h[1]), secs: Number(h[2]) } : null;
  };
  // "Target is cured of diseases up to level 35." -> { what: 'diseases', level: 35 }
  const cures = (m) => {
    const c = (m.use || '').match(/cured of (\w+) up to level (\d+)/);
    return c ? { what: c[1], level: Number(c[2]) } : null;
  };
  const byKind = (k) => p.materials.filter((m) => m.kind === k);
  const kindWord = (m) => KIND_WORD[m.kind] || m.kind;
  const recipeNames = (rs) => D.andList(rs.map((r) => [r.name]));

  // ----- Item pages: bandages, anti-venoms, venom sacs -----
  for (const m of p.materials) {
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const q = m.quality || 'common';
    const h = heal(m), cure = cures(m);
    const sections = [];
    if (m.use) {
      sections.push(D.section('Use', 'Use', [
        { p: [`Use: ${m.use}`] },
        ...(m.use_requires ? [{ p: ['Needs ', D.link(P), ` ${m.use_requires} to use.`] }] : []),
        ...(m.kind === 'bandage' && p.bandage_note ? [{ p: [p.bandage_note] }] : []),
      ]));
    }
    if (made.length) sections.push(D.section('Created_by', 'Created by', [D.table(RECIPE_HEAD, made.map(recipeRow)), { p: [p.skill_note] }]));
    if (m.dropped_by) {
      sections.push(D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]));
    }
    if (used.length || camp.length) {
      sections.push(D.section('Used_for', 'Used for', [
        used.length && D.table(RECIPE_HEAD, used.map(recipeRow)),
        camp.length && { p: ['Camp features built with it:'] },
        camp.length && { ul: camp.map((c) => [D.link(c.profession || P), ' camp: ', D.b(c.name), ' needs ', ...D.join(c.build_reagents.map(counted))]) },
      ]));
    }
    const how = made.length ? [' It is made with ', D.link(P), ' (', ...recipeNames(made), ').'] : used.length ? [' It is used in ', D.link(P), ' to make ', ...D.andList(used.map((r) => [r.creates?.name || r.name])), '.'] : [];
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
            ...(h ? [{ th: 'Heals', segs: [`${h.amount} over ${h.secs} sec`] }] : []),
            ...(cure ? [{ th: 'Cures', segs: [`${cap(cure.what)} up to level ${cure.level}`] }] : []),
            ...(m.use_requires ? [{ th: 'Requires', segs: [D.link(P), ` (${m.use_requires})`] }] : []),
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
          D.b(m.name), ` is a `, D.q(q, q), ` ${m.kind === 'reagent' ? 'crafting reagent' : kindWord(m)}.`,
          ...(m.new_in_forever ? [' It is new in WoW Forever.'] : []),
          ...(h ? [` It heals ${h.amount} damage over ${h.secs} seconds.`] : []),
          ...(cure ? [` It cures ${cure.what} up to level ${cure.level}.`] : []),
          ...how, ...(m.note ? [' ' + m.note] : []),
        ] }],
        toc: sections.length > 2,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const bracketOf = (r) => (r.required_skill == null ? BRACKETS[BRACKETS.length - 1] : BRACKETS.find((b) => b.max && r.required_skill < b.max) || BRACKETS[BRACKETS.length - 2]);
  const newRecipes = recipes.filter((r) => r.new_in_forever);
  const reagentIds = new Map();
  for (const r of recipes) for (const x of r.reagents || []) if (!reagentIds.has(x.item_id)) reagentIds.set(x.item_id, x.name);
  const ownReagents = byKind('reagent');
  const otherReagents = [...reagentIds].filter(([id]) => !mat.has(id));
  const madeFrom = (m) => {
    const rs = madeBy(m.item_id);
    return rs.length ? D.join(rs.map((r) => D.join(r.reagents.map(counted), ' + '))) : [D.unknown()];
  };
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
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
          { th: 'Recipes', segs: [String(recipes.length)] },
          { th: 'New in Forever', segs: [String(newRecipes.length)] },
          { th: 'Camp features', segs: [idx.camp?.length ? idx.camp.join(', ') : '–'] },
          { sub: 'Database' },
          { th: 'Spell', segs: [D.ext(wowhead('spell', p.ranks[0].spell_id), p.ranks[0].spell_id)] },
        ],
      },
      intro: [
        { p: [D.b(P), ' is a secondary ', D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] },
        ...(p.forever_summary ? [{ p: [p.forever_summary] }] : []),
      ],
      toc: true,
      sections: [
        D.section('Training', 'Training', [
          { p: [`Every character can learn ${P} alongside their two primary professions. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'How to learn', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ...(r.requires_level ? [`, level ${r.requires_level}`] : [])]),
            D.cell(r.how_item_id ? [D.ext(wowhead('item', r.how_item_id), r.how.replace(/^Book: | \(item \d+\)$/g, '')), ' (book)'] : [r.how || D.unknown()]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note] },
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [`Recipes are listed by the skill needed to learn them. ${p.skill_note}`] },
          ...BRACKETS.flatMap((b) => {
            const rs = recipes.filter((r) => bracketOf(r) === b);
            return rs.length ? [{ h3: [b.label], id: `Recipes_${b.id}` }, D.table(RECIPE_HEAD, rs.map(recipeRow))] : [];
          }),
          { p: [p.skill_up_rule] },
        ]),
        newRecipes.length && D.section('New_recipes', 'New in Forever', [
          { p: [p.new_recipes_intro || `${newRecipes.length} recipes are new in WoW Forever:`] },
          D.table(RECIPE_HEAD, newRecipes.map(recipeRow)),
        ]),
        D.section('Bandages', 'Bandages', [
          { p: [p.bandage_note] },
          D.table(['Bandage', 'Heals', 'Over', 'Requires', 'Made from', 'Sells for'], byKind('bandage').sort((a, b) => (heal(a)?.amount || 0) - (heal(b)?.amount || 0)).map((m) => [
            D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...newTag(m)]),
            D.cell(heal(m) ? [String(heal(m).amount)] : [D.unknown()], 'num'),
            D.cell(heal(m) ? [`${heal(m).secs} sec`] : [D.unknown()], 'num'),
            D.cell(m.use_requires != null ? [`${P} ${m.use_requires}`] : ['–']),
            D.cell(madeFrom(m)), D.cell(D.val(m.sell_price)),
          ])),
        ]),
        ...CURES.filter((c) => byKind(c.kind).length).map((c) => D.section(c.id, c.label, [
          { p: [p[c.note]] },
          D.table([cap(c.kind), `Cures ${c.what} up to level`, 'Requires', 'Made from', 'Sells for'], byKind(c.kind).sort((a, b) => (cures(a)?.level || 0) - (cures(b)?.level || 0)).map((m) => [
            D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...newTag(m)]),
            D.cell(D.val(cures(m)?.level), 'num'),
            D.cell(m.use_requires != null ? [`${P} ${m.use_requires}`] : ['–']),
            D.cell(madeFrom(m)), D.cell(D.val(m.sell_price)),
          ])),
        ])),
        p.potions_note && D.section('Healing_potions', 'Healing potions', [
          { p: [p.potions_note] },
          D.table(RECIPE_HEAD, recipes.filter((r) => /Healing Potion/.test(r.name)).map(recipeRow)),
        ]),
        D.section('Materials', 'Materials', [
          { p: [p.materials_note] },
          otherReagents.length && { ul: otherReagents.map(([id, name]) => [...itemSegs(id, name), ` (used in ${usedBy(id).length} recipe${usedBy(id).length > 1 ? 's' : ''})`]) },
          ownReagents.length && D.table(['Reagent', 'Item level', 'Sells for', 'Used for'], ownReagents.map((m) => [
            D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...newTag(m)]),
            D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
            D.cell(usedBy(m.item_id).length ? D.join(usedBy(m.item_id).map((r) => itemSegs(r.creates?.item_id, r.creates?.name))) : ['–']),
          ])),
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([...iconSeg(c.placed_icon), D.ext(wowhead('item', c.placed_item_id), c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
              : ['Learned with the profession']),
          ])),
          ...(p.camp_note ? [{ p: [p.camp_note] }] : []),
        ]),
        p.other_items?.length && D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
        D.section('Research_notes', 'Research notes', [
          ...(p.conflicts.length ? [{ p: ['Where sources disagree, or Forever differs from Classic:'] }, { ul: p.conflicts.map((c) => [c]) }] : [{ p: ['No sources disagreed.'] }]),
          { p: ['Not researched yet:'] }, { ul: p.gaps.map((g) => [g]) },
        ]),
        D.section('Sources', 'Sources', [{ ul: p.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [` – ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  });
  return out;
}

module.exports = { pages };
