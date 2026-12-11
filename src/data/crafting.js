// Pages for a production profession whose recipes come from the Forever client (research file with
// recipe_source "client", written by scripts/fetch-recipes.js), as JSON page models for src/pages/Doc.vue:
//   <Profession>           e.g. Blacksmithing: training, specialisations, tools and stations, recipe overview,
//                          plans, materials, camp features, research notes
//   <Profession> recipes   every recipe, by category, with skill-up colours, reagents and how it is learned
//   <crafted item>         e.g. Guard's Chain Helm: the item (infobox, tooltip, set) and its recipe: reagents,
//                          skill-up, station, the plans that teach it and the recipes that use it
//   <plan>                 e.g. Plans: Guard's Chain Helm: what it teaches, the skill it needs and where it drops
// Not a page source of its own: src/data/professions.js calls it for each such profession.
// An item links to its wiki page: a crafted item's or plan's own page, a profession material (such as Copper Bar)
// or a dungeon drop. A crafted item or plan that already has a dungeon item page gets no page here. Only items with
// no wiki page at all (reagents from other professions or vendors) link to Wowhead.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('./research');
const { cap, wowhead, plural, article } = require('../lib/wiki');
const D = require('../lib/doc');

const Doc = () => require('../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);

// Recipe tables on the recipes page, in this order. Each recipe goes in the first category it matches.
const CATEGORIES = [
  { id: 'Mail_armor', label: 'Mail armor', test: (it) => it.category === 'armor' && it.type === 'Mail' },
  { id: 'Plate_armor', label: 'Plate armor', test: (it) => it.category === 'armor' && it.type === 'Plate' },
  { id: 'Shields', label: 'Shields', test: (it) => it.category === 'shield' },
  { id: 'Weapons', label: 'Weapons', test: (it) => it.category === 'weapon' },
  { id: 'Stones', label: 'Sharpening stones, weightstones and other consumables', test: (it) => it.category === 'consumable' },
  { id: 'Parts', label: 'Parts, materials and other items', test: () => true },
];
const SPEC_TAG = { Armorsmith: 'Armorsmith', Weaponsmith: 'Weaponsmith', 'Master Swordsmith': 'Swordsmith', 'Master Hammersmith': 'Hammersmith', 'Master Axesmith': 'Axesmith' };
// Specialisations that are paths of another one (by tag): the recipes page's filter shows them under it
const SPEC_PARENT = { Swordsmith: 'Weaponsmith', Hammersmith: 'Weaponsmith', Axesmith: 'Weaponsmith' };
const specKey = (tag) => tag.toLowerCase().replace(/[^a-z0-9]+/g, '-');

/**
 * ctx: { withPages, index, materialPage: item_id -> { title, profession }, titles: Set of other page titles }
 * Returns { pages, usesOf } where usesOf(item_id) lists this profession's recipes that use the item, for the
 * material pages of gathering professions.
 */
function production(p, ctx) {
  const P = p.profession;
  const RECIPES = `${P} recipes`;
  const items = p.items;
  const recipes = p.recipes;
  const item = (id) => items[id] || { name: p.tools.find((t) => t.item_id === Number(id))?.name || `item ${id}` };

  // Crafted items and plans get pages of their own, unless another page has the title already
  const recipeOf = new Map(recipes.map((r) => [r.creates.item_id, r]));
  const recipeByPlan = new Map(recipes.flatMap((r) => r.plans.map((id) => [id, r])));
  const freeTitle = (id) => !ctx.materialPage.has(Number(id)) && !ctx.titles.has(item(id).name);
  const ownPage = new Map([...recipeOf.keys(), ...recipeByPlan.keys()].filter(freeTitle).map((id) => [Number(id), item(id).name]));

  // An item: icon and name, linked to its wiki page when there is one, else to Wowhead
  const itemSegs = (id, { icon = true } = {}) => {
    const it = item(id);
    const cls = 'q-' + (it.quality || 'common');
    const mp = ctx.materialPage.get(Number(id));
    const to = mp ? mp.title : ownPage.get(Number(id)) || (ctx.titles.has(it.name) ? it.name : null);
    return [...(icon ? iconSeg(it.icon) : []), to ? D.link(to, cls, to === it.name ? null : it.name) : D.ext(wowhead('item', id), it.name, cls)];
  };
  const counted = (x) => [...itemSegs(x.item_id), ...(x.count > 1 ? [` ×${x.count}`] : [])];
  const npcSegs = (npc) => (ctx.titles.has(npc) ? [D.link(npc)] : [npc]);
  const dropText = (by) => [...npcSegs(by.npc), ...(by.drop_chance_pct != null ? [` (${by.drop_chance_pct}%)`] : [])];
  const levels = (r) => [r.skill_up.yellow, r.skill_up.green, r.skill_up.grey];
  const madeItem = (r) => item(r.creates.item_id);
  const categoryOf = (r) => CATEGORIES.find((c) => c.test(madeItem(r)));

  // How a recipe is learned: known from the start, a trainer, or plans (with where the plans come from)
  const planSegs = (id) => {
    const it = item(id);
    const how = it.dropped_by ? ['dropped by ', ...dropText(it.dropped_by)] : it.note ? [it.note] : [];
    return [...itemSegs(id, { icon: false }), ...(it.requires_spec ? [` (${it.requires_spec})`] : []), ...(how.length ? [': ', ...how] : [])];
  };
  const learnedSegs = (r) => (r.learned === 'start' ? ['Known from the start']
    : r.learned === 'trainer' ? ['Trainer']
      : D.join(r.plans.map(planSegs), '; '));
  const specs = (r) => [...new Set(r.plans.map((id) => item(id).requires_spec).filter(Boolean))];
  const nameCell = (r) => {
    const it = madeItem(r);
    return D.cell([
      ...counted(r.creates),
      ...(it.slot || it.type ? [' ', D.unknown(`(${[it.slot, it.category === 'weapon' || it.category === 'shield' ? it.type : null].filter(Boolean).join(' ')})`)] : []),
      ...(r.new_in_forever ? [D.tag('New in Forever')] : []),
      ...specs(r).map((s) => D.tag(SPEC_TAG[s] || s)),
    ]);
  };
  const recipeRow = (r) => [
    nameCell(r),
    D.cell(D.val(r.required_skill), 'num'),
    D.cell([D.skill(r.required_skill, levels(r))]),
    D.cell(D.join(r.reagents.map(counted))),
    D.cell(r.station ? [r.station] : ['–']),
    D.cell(learnedSegs(r)),
  ];
  const RECIPE_HEAD = ['Item', 'Learn', 'Skill-up', 'Reagents', 'Station', 'Learned from'];

  // ----- Recipes page -----
  // Specialisation filter for the recipes page: every row carries data-spec (its specialisations' keys, or "none")
  const specTags = (r) => specs(r).map((x) => SPEC_TAG[x] || x);
  const rowSpec = (r) => ({ 'data-spec': specTags(r).map(specKey).join(' ') || 'none' });
  const present = new Set(recipes.flatMap(specTags));
  const order = [...(p.specializations || []).map((x) => SPEC_TAG[x.name] || x.name), ...present];
  const tagsPresent = [...new Set(order)].filter((t) => present.has(t) || order.some((c) => SPEC_PARENT[c] === t && present.has(c)));
  const countOf = (match) => recipes.filter((r) => !match.length || rowSpec(r)['data-spec'].split(' ').some((k) => match.includes(k))).length;
  const option = (value, label, match, sub) => ({ value, label, match, count: countOf(match), ...(sub ? { sub: true } : {}) });
  const specOptions = [option('all', 'All recipes', []), option('none', 'No specialization', ['none'])];
  for (const t of tagsPresent.filter((t) => !SPEC_PARENT[t])) {
    const kids = tagsPresent.filter((c) => SPEC_PARENT[c] === t);
    specOptions.push(option(specKey(t), kids.length ? `${t} (all)` : t, [t, ...kids].map(specKey)));
    if (kids.length && present.has(t)) specOptions.push(option(`${specKey(t)}-only`, `${t} only`, [specKey(t)], true));
    for (const c of kids) specOptions.push(option(specKey(c), c, [specKey(c)], true));
  }
  const specFilter = present.size && {
    filter: {
      name: 'spec', label: 'Specialization:', options: specOptions,
      note: tagsPresent.some((t) => SPEC_PARENT[t]) ? `${tagsPresent.filter((t) => SPEC_PARENT[t]).join(', ').replace(/, ([^,]*)$/, ' and $1')} are master paths of ${[...new Set(tagsPresent.map((t) => SPEC_PARENT[t]).filter(Boolean))].join(' and ')}, so they are listed under it.` : null,
    },
  };

  const byCategory = CATEGORIES.map((c) => ({ ...c, recipes: recipes.filter((r) => categoryOf(r) === c) })).filter((c) => c.recipes.length);
  const recipesPage = {
    title: RECIPES,
    component: Doc(),
    ...(present.size ? { scripts: ['/assets/filters.js'] } : {}),
    props: {
      title: RECIPES, tab: 'List',
      intro: [
        { p: ['Every ', D.link(P), ` recipe in WoW Forever: ${recipes.length} recipes, ${recipes.filter((r) => r.new_in_forever).length} of them new in Forever. They are listed by what they make, in the order they turn yellow. Every item and plan has its own page with the item's stats, the full recipe and where the plans come from.`] },
        { p: [
          D.b('Learn'), ' is the skill needed to learn the recipe. Plans give it; the client data does not say what a trainer asks for, so trainer recipes show a "?". ',
          D.b('Skill-up'), ' shows the skill levels at which the recipe is orange, yellow, green and grey; those come from the Forever client. ',
          'Almost every recipe needs a ', ...itemSegs(5956), ' in your bags. ', D.b('Station'), ' is where it is made.',
        ] },
        ...(specFilter ? [{ p: ['Recipes whose plans need a specialization are tagged with it. Use the buttons to show only the recipes of one specialization, such as ', D.b(specOptions[specOptions.length - 1].label), ', or only those anyone can learn. The choice is kept in the address (', D.i('?spec=…'), '), so a filtered list can be shared.'] }] : []),
        { key: 'skill' },
        specFilter,
      ].filter(Boolean),
      toc: true,
      sections: byCategory.map((c) => D.section(c.id, c.label, [D.table(RECIPE_HEAD, c.recipes.map(recipeRow), undefined, specFilter ? c.recipes.map(rowSpec) : undefined)])),
    },
  };

  // ----- Profession page -----
  const newCount = recipes.filter((r) => r.new_in_forever).length;
  const idx = ctx.index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const range = (rs) => {
    const ys = rs.map((r) => r.skill_up.yellow);
    return `${Math.min(...ys)}–${Math.max(...ys)}`;
  };
  // Materials: every reagent, with how many recipes use it and where it comes from
  const uses = new Map();
  for (const r of recipes) for (const x of r.reagents) uses.set(x.item_id, (uses.get(x.item_id) || 0) + 1);
  const mats = [...uses].sort((a, b) => b[1] - a[1] || item(a[0]).name.localeCompare(item(b[0]).name));
  const fromProf = (id) => {
    const mp = ctx.materialPage.get(Number(id));
    return mp ? [D.link(mp.profession)] : ['–'];
  };
  const dropPlans = [...new Set(recipes.flatMap((r) => r.plans))].filter((id) => item(id).dropped_by)
    .map((id) => ({ id, r: recipes.find((r) => r.plans.includes(id)) }))
    .sort((a, b) => (item(a.id).required_skill || 0) - (item(b.id).required_skill || 0) || item(a.id).name.localeCompare(item(b.id).name));
  const notedPlans = new Map(); // note -> plan item IDs
  for (const id of new Set(recipes.flatMap((r) => r.plans))) {
    const n = item(id).note;
    if (n && !item(id).dropped_by) notedPlans.set(n, [...(notedPlans.get(n) || []), id]);
  }
  const stationCount = (s) => recipes.filter((r) => r.station === s).length;
  const stations = [...new Set(recipes.map((r) => r.station).filter(Boolean))].sort((a, b) => stationCount(b) - stationCount(a));
  const left = p.client?.classic_left_out || [];

  const professionPage = {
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
          { th: 'Tool', segs: p.tools.length ? D.join(p.tools.map((t) => itemSegs(t.item_id))) : ['–'] },
          { th: 'Supplied by', segs: D.join(ctx.index.groups.flatMap((g) => g.professions).filter((x) => x.feeds?.includes(P)).map((x) => (ctx.withPages.has(x.name) ? [D.link(x.name)] : [x.name]))) },
          { th: 'Recipes', segs: [D.link(RECIPES, null, String(recipes.length))] },
          { th: 'New in Forever', segs: [String(newCount)] },
          { th: 'Camp features', segs: [idx.camp?.join(', ') || '–'] },
        ],
      },
      intro: [{ p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] }],
      toc: true,
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from a ${P.toLowerCase()} trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note || 'Maximum skill comes from the Forever spell tooltips. The skill and level needed to train each rank are the Classic values and have not been confirmed for Forever.'] },
          { p: [`${recipes.filter((r) => r.learned === 'start').length} recipes are known from the start: `, ...D.andList(recipes.filter((r) => r.learned === 'start').map((r) => itemSegs(r.creates.item_id))), '.'] },
        ]),
        p.specializations?.length && D.section('Specialisations', 'Specialisations', [
          { p: ['Classic blacksmiths can specialise once, and the specialisation spells are in the Forever client. Plans that need one say so, and the recipe tables tag them.'] },
          D.table(['Specialisation', 'Recipes', 'Notes'], p.specializations.map((s) => [
            D.cell([D.ext(wowhead('spell', s.spell_id), s.name)]),
            D.cell([String(recipes.filter((r) => specs(r).includes(s.name)).length)], 'num'),
            D.cell([s.note]),
          ])),
          p.specializations_note && { p: [p.specializations_note] },
        ]),
        D.section('Tools', 'Tools and stations', [
          { ul: p.tools.map((t) => [...itemSegs(t.item_id), `: ${t.note}`]) },
          { p: [p.stations_note] },
          D.table(['Station', 'Recipes'], stations.map((s) => [D.cell([s]), D.cell([String(stationCount(s))], 'num')])),
          { p: [`${recipes.filter((r) => !r.station).length} recipes need no station.`] },
        ]),
        D.section('Recipes', 'Recipes', [
          { p: [`${P} has ${recipes.length} recipes in WoW Forever. Forever adds ${newCount} of them. The full list, with reagents, skill-up colours and how each is learned, is on `, D.link(RECIPES), '.'] },
          D.table(['Category', 'Recipes', 'New in Forever', 'Turn yellow at'], byCategory.map((c) => [
            D.cell([D.link(RECIPES, null, c.label, c.id)]),
            D.cell([String(c.recipes.length)], 'num'),
            D.cell([String(c.recipes.filter((r) => r.new_in_forever).length)], 'num'),
            D.cell([range(c.recipes)], 'num'),
          ])),
          { p: ['How recipes are learned: ', `${plural(recipes.filter((r) => r.learned === 'trainer').length, 'recipe')} from a trainer, ${plural(recipes.filter((r) => r.learned === 'plans').length, 'recipe')} from plans and ${recipes.filter((r) => r.learned === 'start').length} known from the start.`] },
        ]),
        D.section('Plans', 'Plans', [
          { p: ['Plans are recipe items. Using one teaches its recipe, and each gives the skill it needs. Wowhead\'s tooltip data names a source only for plans that drop, and for a few reputation and quest plans; vendor-sold plans are not covered yet.'] },
          dropPlans.length && { h3: ['Plans that drop'], id: 'Plans_that_drop' },
          dropPlans.length && D.table(['Plans', 'Learn', 'Dropped by'], dropPlans.map(({ id }) => [
            D.cell([...itemSegs(id), ...(item(id).requires_spec ? [D.tag(SPEC_TAG[item(id).requires_spec])] : [])]),
            D.cell(D.val(item(id).required_skill), 'num'),
            D.cell(dropText(item(id).dropped_by)),
          ])),
          notedPlans.size && { h3: ['Reputation and quest plans'], id: 'Reputation_plans' },
          notedPlans.size && { ul: [...notedPlans].map(([note, ids]) => ({ segs: [note], ul: ids.map((id) => [...itemSegs(id, { icon: false }), ` (${P} `, ...D.val(item(id).required_skill), ')']) })) },
        ]),
        D.section('Materials', 'Materials', [
          { p: [`Every reagent ${P} recipes use, most used first. Items with a wiki page link to it.`] },
          D.table(['Reagent', 'Used in', 'Gathered or made with'], mats.map(([id, n]) => [
            D.cell(itemSegs(id)), D.cell([plural(n, 'recipe')], 'num'), D.cell(fromProf(id)),
          ])),
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? dropText(c.blueprint_source) : [D.unknown()])]
              : c.kind === 'crafted' ? [`Made with ${P} (see `, D.link(RECIPES, null, 'recipes', 'Parts'), ')'] : ['Learned with the profession']),
          ])),
          ...p.camp.filter((c) => c.note).map((c) => ({ p: [c.note] })),
        ]),
        D.section('Research_notes', 'Research notes', [
          { p: [`Recipes come from the Forever client tables (build ${p.client?.build ?? '?'}). The client still carries recipes from other Classic versions, so the list keeps a recipe only if it is Forever's own (spell ID 1230000 or above), or a Classic recipe whose item and plans are on Wowhead Forever. ${p.client?.season_of_discovery_left_out ?? 0} Season of Discovery recipes are left out.`] },
          left.length && { p: [`${left.length} Classic recipes are in the client but left out, because Wowhead Forever does not know their plans. They may have been removed from Forever: `, ...D.andList(left.map((r) => [D.ext(wowhead('spell', r.spell_id), r.name)])), '.'] },
          ...(p.conflicts.length ? [{ p: ['Where sources disagree:'] }, { ul: p.conflicts.map((c) => [c]) }] : []),
          { p: ['Not researched yet:'] }, { ul: p.gaps.map((g) => [g]) },
        ]),
        D.section('Sources', 'Sources', [{ ul: p.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [` – ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  };

  const usesOf = (id) => recipes.filter((r) => r.reagents.some((x) => x.item_id === id))
    .map((r) => ({ recipe: r, count: r.reagents.find((x) => x.item_id === id).count }));
  const recipeUseRow = ({ recipe: r, count }) => [nameCell(r), D.cell([D.skill(r.required_skill, levels(r))]), D.cell([String(count)], 'num')];
  // ----- Crafted item and plan pages -----
  const money = (c) => [[Math.floor(c / 10000), 'g'], [Math.floor(c / 100) % 100, 's'], [c % 100, 'c']].filter(([n]) => n).map(([n, u]) => n + u).join(' ');
  const qBorder = (q) => (!q || q === 'poor' || q === 'common' ? '' : ` q-border-${q}`);
  const image = (it) => ({ cls: `item-icon${qBorder(it.quality)}`, label: iconExists(it.icon) ? `${it.name} icon` : 'Item icon placeholder', src: iconExists(it.icon) ? `/assets/icons/${it.icon}.jpg` : null, placeholder: !iconExists(it.icon) });
  const lower = (x) => String(x).toLowerCase();
  // "a rare mail armor piece for the head slot", "an epic two-hand axe", "a common consumable"
  const describe = (it) => {
    const q = it.quality ? `${it.quality} ` : '';
    const what = it.category === 'armor' ? `${it.type ? lower(it.type) + ' ' : ''}armor piece${it.slot ? ` for the ${lower(it.slot)} slot` : ''}`
      : it.category === 'weapon' ? `${it.slot ? lower(it.slot) + ' ' : ''}${lower(it.type || 'weapon')}`
        : it.category === 'shield' ? 'shield'
          : it.category === 'consumable' ? 'consumable'
            : it.category === 'trade' ? 'crafting reagent' : 'item';
    const phrase = q + what;
    return [`${article(phrase)} `, ...(it.quality ? [D.q(it.quality, it.quality), ` ${what}`] : [what])];
  };
  const learnSentence = (r) => {
    if (r.learned === 'start') return [`Every ${lower(P === 'Blacksmithing' ? 'blacksmith' : P)} knows the recipe from the start.`];
    if (r.learned === 'trainer') return [`The recipe is learned from a ${P} trainer.`];
    const parts = r.plans.map((id) => {
      const pl = item(id);
      return [...itemSegs(id, { icon: false }), ...(pl.dropped_by ? [', which drops from ', ...dropText(pl.dropped_by)] : pl.note ? [` (${pl.note.replace(/\.$/, '')})`] : [])];
    });
    return ['The recipe is taught by ', ...D.join(parts, '; or by '), '.'];
  };
  const specSentence = (r) => {
    const s = specs(r);
    return s.length ? [` The plans need the ${D.andList(s.map((x) => [x])).join('')} specialization.`] : [];
  };
  const tooltipOf = (id) => {
    const it = item(id), w = it.weapon;
    return [
      { cls: `tt-name q-${it.quality || 'common'}`, segs: [it.name] },
      it.item_level && { cls: 'tt-dim', segs: [`Item Level ${it.item_level}`] },
      it.binding && { segs: [it.binding] },
      it.unique && { segs: [it.unique] },
      (it.slot || it.type) && { split: [[it.slot || ''], [it.category === 'armor' || it.category === 'weapon' || it.category === 'shield' ? it.type || '' : '']] },
      w && w.damage_min != null && { split: [[`${w.damage_min} - ${w.damage_max} Damage`], [`Speed ${w.speed.toFixed(2)}`]] },
      w && w.dps != null && { segs: [`(${w.dps} damage per second)`] },
      it.armor != null && { segs: [`${it.armor} Armor`] },
      ...(it.stats || []).map((x) => ({ segs: [x] })),
      it.durability && { segs: [`Durability ${it.durability} / ${it.durability}`] },
      it.classes && { segs: [`Classes: ${it.classes.join(', ')}`] },
      it.required_level && { segs: [`Requires Level ${it.required_level}`] },
      ...(it.requires || []).map((x) => ({ segs: [x] })),
      ...(it.effects || []).map((x) => ({ cls: 'tt-green', segs: [x] })),
      it.description && { cls: 'tt-dim', segs: [`"${it.description}"`] },
      it.set && { cls: 'tt-dim', segs: [`${it.set.name} (0/${it.set.pieces.length})`] },
      ...(it.set ? it.set.bonuses.map((b) => ({ cls: 'tt-dim', segs: [`(${b.pieces}) Set: ${b.text}`] })) : []),
      it.max_stack > 1 && { segs: [`Max Stack: ${it.max_stack}`] },
      it.sell_price && { segs: [`Sell Price: ${money(it.sell_price)}`] },
    ].filter(Boolean);
  };
  const reagentTable = (r) => D.table(['Reagent', 'Count', 'Comes from'], r.reagents.map((x) => {
    const mp = ctx.materialPage.get(Number(x.item_id));
    const made = recipeOf.get(x.item_id);
    return [D.cell(itemSegs(x.item_id)), D.cell([String(x.count)], 'num'),
      D.cell(mp ? [D.link(mp.profession)] : made ? ['Made with ', D.link(P)] : ['–'])];
  }));
  const recipeBlocks = (r) => [
    { p: [
      `Makes ${r.creates.count > 1 ? `${r.creates.count} at a time` : 'one'}. `,
      ...(r.station ? ['Made at ', article(r.station) === 'an' ? 'an ' : 'a ', D.b(r.station), '. '] : []),
      ...(r.tool ? ['Needs a ', ...itemSegs(p.tools.find((t) => t.name === r.tool)?.item_id || 5956), ' in your bags.'] : []),
    ] },
    reagentTable(r),
    { p: [D.b('Skill-up:'), ' the recipe is ', ...(r.required_skill ? [`orange from ${r.required_skill}, `] : []), `yellow from ${r.skill_up.yellow}, green from ${r.skill_up.green} and grey from ${r.skill_up.grey}.`] },
    { p: [D.skill(r.required_skill, levels(r))] },
  ];
  const learnBlocks = (r) => (r.plans.length ? [
    { p: learnSentence(r) },
    D.table(['Plans', 'Requires', 'Specialization', 'Source'], r.plans.map((id) => {
      const pl = item(id);
      return [D.cell(itemSegs(id)), D.cell([`${P} (`, ...D.val(pl.required_skill), ')'], 'nowrap'),
        D.cell(pl.requires_spec ? [pl.requires_spec] : ['–']),
        D.cell(pl.dropped_by ? ['Dropped by ', ...dropText(pl.dropped_by)] : pl.note ? [pl.note] : [D.unknown()])];
    })),
  ] : [{ p: learnSentence(r) }]);
  const usedInBlocks = (id) => {
    const u = usesOf(id);
    return u.length ? [{ p: [`${u.length} other ${P} recipe${u.length === 1 ? ' uses' : 's use'} it.`] }, D.table(['Recipe', 'Skill-up', 'Count'], u.map(recipeUseRow))] : [];
  };

  const itemPage = (r) => {
    const id = r.creates.item_id, it = item(id), w = it.weapon;
    const s = specs(r);
    const setPieces = it.set ? it.set.pieces : [];
    return {
      title: ownPage.get(id), component: Doc(),
      searchNote: `${P} ${r.required_skill ?? r.skill_up.yellow}`,
      props: {
        title: ownPage.get(id), tab: 'Item',
        infobox: {
          name: it.name, image: image(it),
          rows: [
            { th: 'Quality', segs: it.quality ? [D.q(it.quality, cap(it.quality))] : [D.unknown()] },
            { th: 'Item level', segs: D.val(it.item_level) },
            ...(it.required_level ? [{ th: 'Requires level', segs: [String(it.required_level)] }] : []),
            ...(it.slot ? [{ th: 'Slot', segs: [it.slot] }] : []),
            ...(it.type ? [{ th: 'Type', segs: [it.type] }] : []),
            ...(it.binding ? [{ th: 'Binding', segs: [it.binding] }] : []),
            ...(it.armor != null ? [{ th: 'Armor', segs: [String(it.armor)] }] : []),
            ...(it.durability ? [{ th: 'Durability', segs: [String(it.durability)] }] : []),
            ...(it.sell_price ? [{ th: 'Sell price', segs: [money(it.sell_price)] }] : []),
            ...(w && w.damage_min != null ? [
              { sub: 'Weapon' },
              { th: 'Damage', segs: [`${w.damage_min} – ${w.damage_max}`] },
              { th: 'Speed', segs: [w.speed.toFixed(2)] },
              { th: 'DPS', segs: [String(w.dps)] },
            ] : []),
            { sub: 'Crafting' },
            { th: 'Profession', segs: [D.link(P)] },
            { th: 'Learn at', segs: D.val(r.required_skill) },
            { th: 'Skill-up', segs: [`${r.skill_up.yellow} / ${r.skill_up.green} / ${r.skill_up.grey}`] },
            { th: 'Station', segs: r.station ? [r.station] : ['–'] },
            ...(s.length ? [{ th: 'Specialization', segs: [s.join(', ')] }] : []),
            { th: 'Learned from', segs: r.learned === 'plans' ? D.join(r.plans.map((x) => itemSegs(x, { icon: false })), ', ') : learnedSegs(r) },
            ...(r.new_in_forever ? [{ th: 'New in Forever', segs: ['Yes'] }] : []),
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(id)] },
            { th: 'Recipe spell ID', segs: [String(r.spell_id)] },
          ],
        },
        intro: [{ p: [
          D.b(it.name), ' is ', ...describe(it), ...(it.required_level ? [` that requires level ${it.required_level}`] : []), '. ',
          'It is made with ', D.link(P), r.required_skill ? ` (skill ${r.required_skill})` : '', '. ',
          ...learnSentence(r), ...specSentence(r),
          ...(r.new_in_forever ? [' The recipe is new in WoW Forever.'] : []),
        ] }],
        toc: true,
        sections: [
          D.section('Tooltip', 'Tooltip', [{ tooltip: tooltipOf(id) }]),
          D.section('Recipe', 'Recipe', recipeBlocks(r)),
          D.section('Learning', 'Learning the recipe', learnBlocks(r)),
          it.set && D.section('Set', 'Item set', [
            { p: [`${it.name} is part of the `, D.b(it.set.name), ` set of ${setPieces.length} pieces.`] },
            D.table(['Piece', 'Made with'], setPieces.map((x) => [
              D.cell(ownPage.has(x.item_id) || items[x.item_id] ? itemSegs(x.item_id) : [D.ext(wowhead('item', x.item_id), x.name)]),
              D.cell(recipeOf.has(x.item_id) ? [D.link(P)] : ['–']),
            ])),
            { p: [D.b('Set bonuses:')] },
            { ul: it.set.bonuses.map((b) => [`(${b.pieces}) `, b.text]) },
          ]),
          usesOf(id).length && D.section('Used_in', 'Used in', usedInBlocks(id)),
          D.section('External_links', 'External links', [{ ul: [
            [D.ext(wowhead('item', id), `${it.name} on Wowhead`)],
            [D.ext(wowhead('spell', r.spell_id), `Recipe spell: ${r.name} on Wowhead`)],
          ] }]),
        ].filter(Boolean),
      },
    };
  };

  const planPage = (id) => {
    const pl = item(id), r = recipeByPlan.get(id), made = madeItem(r);
    return {
      title: ownPage.get(id), component: Doc(),
      searchNote: `${P} ${pl.required_skill ?? ''}`.trim(),
      props: {
        title: ownPage.get(id), tab: 'Item',
        infobox: {
          name: pl.name, image: image(pl),
          rows: [
            { th: 'Quality', segs: pl.quality ? [D.q(pl.quality, cap(pl.quality))] : [D.unknown()] },
            { th: 'Item level', segs: D.val(pl.item_level) },
            { th: 'Requires', segs: [D.link(P), ' (', ...D.val(pl.required_skill), ')'] },
            ...(pl.requires_spec ? [{ th: 'Specialization', segs: [pl.requires_spec] }] : []),
            { th: 'Teaches', segs: itemSegs(r.creates.item_id) },
            { th: 'Source', segs: pl.dropped_by ? ['Dropped by ', ...dropText(pl.dropped_by)] : pl.note ? [pl.note] : [D.unknown()] },
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(id)] },
          ],
        },
        intro: [{ p: [
          D.b(pl.name), ` is ${article(pl.quality || 'p')} `, ...(pl.quality ? [D.q(pl.quality, pl.quality), ' '] : []), `${P} plan. It teaches the recipe for `, ...itemSegs(r.creates.item_id, { icon: false }),
          ` and needs ${P}`, ...(pl.required_skill ? [` ${pl.required_skill}`] : []), pl.requires_spec ? ` and the ${pl.requires_spec} specialization` : '', ' to learn. ',
          ...(pl.dropped_by ? ['It drops from ', ...dropText(pl.dropped_by), '.'] : pl.note ? [pl.note.replace(/([^.])$/, '$1.')] : ['Where it comes from has not been researched yet.']),
          ...(r.new_in_forever ? [' The recipe is new in WoW Forever.'] : []),
        ] }],
        toc: true,
        sections: [
          D.section('Teaches', 'Teaches', [
            { p: ['Using the plans teaches ', ...itemSegs(r.creates.item_id), ':'] },
            { tooltip: tooltipOf(r.creates.item_id) },
          ]),
          D.section('Recipe', 'Recipe', recipeBlocks(r)),
          r.plans.length > 1 && D.section('Other_plans', 'Other plans for the recipe', [
            D.table(['Plans', 'Source'], r.plans.filter((x) => x !== id).map((x) => [
              D.cell(itemSegs(x)), D.cell(item(x).dropped_by ? ['Dropped by ', ...dropText(item(x).dropped_by)] : item(x).note ? [item(x).note] : [D.unknown()]),
            ])),
          ]),
          D.section('External_links', 'External links', [{ ul: [
            [D.ext(wowhead('item', id), `${pl.name} on Wowhead`)],
            [D.ext(wowhead('item', r.creates.item_id), `${made.name} on Wowhead`)],
          ] }]),
        ].filter(Boolean),
      },
    };
  };

  const itemPages = recipes.filter((r) => ownPage.has(r.creates.item_id)).map(itemPage);
  const planPages = [...recipeByPlan.keys()].filter((id) => ownPage.has(id)).sort((a, b) => a - b).map(planPage);
  return { pages: [professionPage, recipesPage, ...itemPages, ...planPages], usesOf, recipeUseRow, RECIPES };
}

module.exports = { production };
