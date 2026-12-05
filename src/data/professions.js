// Profession pages from research/professions/*.json, as JSON page models for src/pages/Doc.vue:
//   Professions    hub listing every profession (research/professions/index.json)
//   <Profession>   e.g. Mining: training, nodes, smelting/recipes, materials, camp, Forever changes
//   <P> recipes    e.g. Tailoring recipes: every recipe by rank, when a profession has more than RECIPES_INLINE
//                  (fewer are listed on the profession page itself)
//   (ranks_note replaces the sentence under the rank table when max skill is not from the Forever tooltips)
//   <Node>         e.g. Copper Vein: required skill, skill-up colours, zones, spawn maps, contents
//   <Material>     e.g. Copper Ore: item infobox, where it is gathered, what makes it, what uses it
//   A node and a material with the same name (Peacebloom the herb and the plant it is picked from) share one
//   page: the item's infobox and sections, plus the node's skill, locations and contents.
// Wording that differs by profession comes from the research file: gather_verb ("Mining it gives"),
// recipe_section (Mining's Smelting), materials_note. Fishing pools have no required skill and no mapped
// spawns, so the research file can name its nodes (node_word: "pool") and replace the skill bar and the
// location maps with notes (node_skill_note, node_locations_note). See research/professions/README.md.
// Items are shared across professions: a material has one page, owned by one profession file, that lists
// every profession's recipes that make or use it (Linen Cloth: Tailoring and First Aid). Items without a material
// page link to a dungeon item page of the same name when there is one, otherwise to Wowhead.
// Research data comes from scripts/fetch-recipes.py (recipes, from the Forever client tables),
// scripts/fetch-professions.js (Wowhead Forever tooltip API) and hand-written fields.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('./research');
const { cap, article, wowhead } = require('../lib/wiki');
const { zoneMap, zonePageFor, pinTypeFor } = require('../lib/maps');
const D = require('../lib/doc');

const Doc = () => require('../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const newTags = (x) => [...(x?.new_in_forever ? [D.tag('New in Forever')] : []), ...(x?.scarce ? [D.tag('Scarce')] : [])];
// A zone name, linked to its zone page (src/data/zones.js) when it has one
const zoneSegs = (id, name) => (name == null ? [D.unknown()] : zonePageFor(id) ? [D.link(zonePageFor(id))] : [name]);
const KIND_WORD = {
  ore: 'ore', stone: 'stone', gem: 'gem', bar: 'metal bar', herb: 'herb', seed: 'seed', fish: 'fish', catch: 'catch', tool: 'tool',
  leather: 'leather', cloth: 'cloth', metal: 'metal or stone', meat: 'cooking ingredient', elemental: 'elemental', enchanting: 'enchanting material',
  part: 'part', other: 'trade good', reagent: 'reagent',
};
// Material tables on the profession page, in this order; kinds not listed here (tools) get no table
const MATERIAL_KINDS = ['ore', 'stone', 'gem', 'bar', 'herb', 'seed', 'fish', 'catch', 'leather', 'cloth', 'metal', 'meat', 'elemental', 'enchanting', 'part', 'reagent', 'other'];
const KIND_PLURAL = { // otherwise the kind word plus "s"
  fish: 'fish', catch: 'other catches', leather: 'leather, hides and scales', cloth: 'cloth', metal: 'metal and stone', meat: 'cooking ingredients',
  enchanting: 'enchanting materials', other: 'other trade goods',
};
const RECIPES_INLINE = 60; // more recipes than this get their own "<P> recipes" page
const RANKS = [['Apprentice', 0], ['Journeyman', 75], ['Expert', 150], ['Artisan', 225]];
// Where a recipe sits in the skill order: its required skill, or where it turns yellow when that is not known
const recipeKey = (r) => r.required_skill ?? r.skill_levels?.[1] ?? 0;
const rankOf = (r) => [...RANKS].reverse().find(([, min]) => recipeKey(r) >= min)[0];

// Shared across every profession file: material pages, recipes, items with pages elsewhere (see pages())
function profession(p, ctx) {
  const { withPages, index } = ctx;
  const P = p.profession;
  const out = [];
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const matLink = (id, name) => ctx.itemLink(id, name);
  const counted = (r) => [...matLink(r.item_id, r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])];

  // Group node objects by name: "Copper Vein" is several objects in different zones
  const groups = ctx.groupsOf(p);
  // "Zephras Isle (339), The Barrens (59)": objects that share a zone are added together, most spawns first
  const zonesOf = (g) => {
    const z = new Map();
    for (const o of spawnSets(g.objs).filter((x) => x.zone)) {
      const e = z.get(o.zone) || { id: o.zone_id, n: 0 };
      e.n += o.spawn_count || 0;
      z.set(o.zone, e);
    }
    const parts = [...z].sort((a, b) => b[1].n - a[1].n).map(([name, { id, n }]) => [...zoneSegs(id, name), ...(n ? [` (${n})`] : [])]);
    return parts.length ? D.join(parts) : [D.unknown()];
  };
  const contentsOf = (ids) => (ids.length ? D.join(ids.map((id) => matLink(id))) : [D.unknown()]);
  // One map per zone, with every object of the node that spawns there. The pin icon follows the profession.
  const spawnMaps = (g) => {
    const zones = new Map();
    for (const o of spawnSets(g.objs).filter((x) => x.coords?.length)) {
      const key = o.zone_id ?? o.zone;
      if (!zones.has(key)) zones.set(key, { zoneId: o.zone_id, zone: o.zone, ids: [], coords: [] });
      const z = zones.get(key);
      if (!z.ids.includes(o.object_id)) z.ids.push(o.object_id);
      z.coords.push(...o.coords);
    }
    return [...zones.values()].flatMap((z) => [
      { h3: [...zoneSegs(z.zoneId, z.zone), ` (object${z.ids.length > 1 ? 's' : ''} ${z.ids.join(', ')})`] },
      { map: zoneMap({ zoneId: z.zoneId, zoneName: z.zone, pins: z.coords.map(([x, y]) => ({ x, y, type: pinTypeFor(P), label: g.name })) }) },
    ]);
  };

  // ----- Recipes -----
  const plannedMadeBy = (id) => (p.recipes_unresearched || []).filter((r) => r.creates_item_id === id);
  const plannedUsedBy = (id) => (p.recipes_unresearched || []).filter((r) => r.reagent_item_ids?.includes(id));
  const skillCell = (r) => D.cell(r.skill_levels ? [D.skill(r.skill_levels)] : D.val(r.required_skill));
  const recipeName = (r) => [...iconSeg(r.icon), ...(r.creates ? matLink(r.creates.item_id, r.creates.name).filter((x) => !x.icon) : [r.name]),
    ...(r.creates?.count > 1 ? [` ×${r.creates.count}`] : []), ...newTags(r)];
  // Reagents, then what else the recipe needs: an object nearby (Anvil) and tools in the bags
  const needs = (r) => [...(r.focus ? [r.focus] : []), ...(r.tools || []).map((t) => t.name)];
  const reagentCell = (r) => D.cell([
    ...(r.reagents?.length ? D.join(r.reagents.map(counted)) : ['–']),
    ...(needs(r).length ? [D.i(` Needs ${needs(r).join(', ')}.`)] : []),
  ]);
  const learnedCell = (r) => D.cell(r.learned === 'item' && r.recipe_items?.length
    ? D.join(r.recipe_items.map((x) => [
      ...matLink(x.item_id, x.name),
      ...(x.reputation ? [` (${x.reputation.faction}, ${x.reputation.standing})`] : []),
      ...(x.dropped_by ? [` (drops from ${x.dropped_by.npc}${x.dropped_by.drop_chance_pct != null ? `, ${x.dropped_by.drop_chance_pct}%` : ''})`] : []),
    ]), '; ')
    : r.learned === 'profession' ? ['Learned with the profession'] : r.learned === 'trainer' ? ['Trainer'] : [D.unknown()]);
  const RECIPE_HEAD = ['Recipe', 'Skill', 'Reagents', 'Learned from'];
  const recipeRow = (r) => [D.cell(recipeName(r)), skillCell(r), reagentCell(r), learnedCell(r)];
  // On item pages: recipes from every profession, with the profession named
  const XRECIPE_HEAD = ['Recipe', 'Profession', 'Skill', 'Reagents'];
  const xrecipeRow = ({ P: q, r }) => [D.cell(recipeName(r)), D.cell([D.link(q)]), skillCell(r), reagentCell(r)];

  // ----- Materials: what makes and uses each one, in every profession -----
  const kindWord = (m) => KIND_WORD[m.kind] || m.kind;
  const itemImage = (m) => {
    const q = m.quality || 'common';
    return { cls: `item-icon${q === 'poor' || q === 'common' ? '' : ' q-border-' + q}`, label: `${m.name} icon`, src: iconExists(m.icon) ? `/assets/icons/${m.icon}.jpg` : null };
  };
  const itemRows = (m) => {
    const q = m.quality || 'common';
    return [
      { th: 'Quality', segs: m.quality ? [D.q(q, cap(q))] : [D.unknown()] },
      { th: 'Type', segs: [cap(kindWord(m))] },
      { th: 'Item level', segs: D.val(m.item_level) },
      { th: 'Max stack', segs: D.val(m.max_stack) },
      { th: 'Sell price', segs: D.val(m.sell_price) },
      { th: 'Profession', segs: [D.link(P)] },
    ];
  };
  // "Copper Ore is a common ore used as a crafting reagent." With no known quality the article goes with the kind.
  const itemSentence = (m) => {
    const q = m.quality || 'common';
    return [
      D.b(m.name), ` is ${article(m.quality || kindWord(m))} `, ...(m.quality ? [D.q(q, q), ' '] : []),
      `${kindWord(m)}${m.kind === 'tool' ? '' : ' used as a crafting reagent'}.`,
      // Scarcity is shown by the Scarce tag in tables and explained in each scarce material's note
      `${m.new_in_forever ? ' It is new in WoW Forever.' : ''} `,
    ];
  };
  const professionsOf = (rs) => [...new Set(rs.map((x) => x.P))];
  // Sections about the item: other nodes it comes from, recipes that make or use it, drops, camp features
  const itemSections = (m, self) => {
    const nodes = groups.filter((g) => g !== self && g.contains.includes(m.item_id));
    const made = ctx.madeBy(m.item_id), used = ctx.usedBy(m.item_id), camp = ctx.campUses(m.item_id);
    const plannedMade = plannedMadeBy(m.item_id), plannedUsed = plannedUsedBy(m.item_id);
    const names = (rs) => D.andList(rs.map((r) => [r.name]));
    // "It is made with Tailoring by Bolt of Linen Cloth" reads badly: name the recipes only when they are named otherwise
    const madeWith = (rs, also = '') => {
      const other = rs.map((x) => x.r).filter((r) => r.name !== m.name);
      return [`It is${also} made with `, ...D.andList(professionsOf(rs).map((q) => [D.link(q)])), ...(other.length ? [' by ', ...names(other)] : []), '.'];
    };
    const how = nodes.length ? ['It is gathered with ', D.link(P), ' from ', ...D.andList(nodes.map((g) => [D.link(g.name)])), '.']
      : m.skinned ? ['It is gathered with ', D.link(P), ' from the corpses of creatures.', ...(made.length ? [' ', ...madeWith(made, ' also')] : [])]
        : made.length ? madeWith(made)
          : plannedMade.length ? ['It is made with ', D.link(P), ' by ', ...names(plannedMade), '.']
            : m.kind === 'tool' ? ['It is needed to use ', D.link(P), '.'] : [];
    const sections = [];
    if (nodes.length) {
      sections.push(D.section('Gathered_from', self ? 'Also gathered from' : 'Gathered from', [
        { p: [p.nodes_contents_basis] },
        D.table(['Node', 'Requires', 'Zones (spawn points)'], nodes.map((g) => [D.cell([D.link(g.name)]), D.cell(D.val(g.req), 'num'), D.cell(zonesOf(g))])),
      ]));
    }
    if (made.length || plannedMade.length) {
      sections.push(D.section('Created_by', 'Created by', [
        made.length && D.table(XRECIPE_HEAD, made.map(xrecipeRow)),
        plannedMade.length && { p: ['New in Forever, not yet confirmed on Wowhead:'] },
        plannedMade.length && { ul: plannedMade.map((r) => [D.b(r.name), ' (', D.link(P), ` ${r.required_skill}): ${r.note}`]) },
      ]));
    }
    if (m.dropped_by && !['bar', 'tool'].includes(m.kind)) {
      sections.push(D.section('Drops', 'Dropped by', [{ p: [`Wowhead also lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]));
    }
    if (used.length || plannedUsed.length || camp.length) {
      const by = professionsOf(used);
      sections.push(D.section('Used_for', by.length === 1 && !camp.some((c) => c.P !== by[0]) ? `Used in ${by[0]}` : 'Used in professions', [
        used.length && D.table(XRECIPE_HEAD, used.map(xrecipeRow)),
        plannedUsed.length && { ul: plannedUsed.map((r) => [D.b(r.name), ' (', D.link(P), ` ${r.required_skill}, not yet confirmed): ${r.note}`]) },
        camp.length && { p: ['Camp features built with it:'] },
        camp.length && { ul: camp.map(({ P: q, c }) => [D.link(q), ' camp: ', D.b(c.name), ' needs ', ...D.join(c.build_reagents.map(counted))]) },
      ]));
    }
    return { how, sections };
  };
  const byName = new Map(p.materials.map((m) => [m.name, m]));

  // ----- Node pages (with the item, when a material has the node's name) -----
  const gives = p.gather_phrase || `${p.gather_verb || 'Gathering'} it gives`;
  const nodeWord = p.node_word || 'node';
  for (const g of groups) {
    const m = byName.get(g.name) || null;
    const item = m ? itemSections(m, g) : null;
    // Fishing pools need no skill of their own: say what the node is, without "that needs Fishing ?"
    const noSkill = g.req == null && !!p.node_skill_note;
    const mapped = g.objs.some((o) => o.zone);
    const nodeSentence = [
      ...(noSkill
        ? (m ? [] : [D.b(g.name), ` is a ${P.toLowerCase()} ${nodeWord}.${g.new_in_forever ? ' It is new in WoW Forever.' : ''} `])
        : [
          ...(m ? [`Its ${P.toLowerCase()} ${nodeWord} needs `] : [D.b(g.name), ` is ${g.variant === 'ooze' ? 'an ooze-covered' : 'a'} ${P.toLowerCase()} ${nodeWord} that needs `]),
          D.link(P), ' ', ...D.val(g.req),
          `.${!m && g.new_in_forever ? ' It is new in WoW Forever.' : ''} `,
        ]),
      ...(g.contains.length ? [`${gives} `, ...D.andList(g.contains.map((id) => matLink(id))), '.'] : ['What it contains is not known yet.']),
    ];
    const requiresRow = noSkill ? [] : [{ th: 'Requires', segs: [D.link(P), ' (', ...D.val(g.req), ')'] }];
    const objectIds = { th: `Object ID${g.objs.length > 1 ? 's' : ''}`, segs: [g.objs.map((o) => o.object_id).join(', ')] };
    const zoneCount = new Set(spawnSets(g.objs).filter((o) => o.zone).map((o) => o.zone)).size;
    const sets = spawnSets(g.objs).sort((a, b) => (b.spawn_count || 0) - (a.spawn_count || 0));
    const anyOld = sets.some((o) => !o.current);
    out.push({
      title: g.name,
      component: Doc(),
      props: {
        title: g.name, tab: m ? 'Item' : 'Object',
        infobox: m
          ? {
            name: g.name,
            image: itemImage(m),
            rows: [
              ...itemRows(m),
              { sub: cap(nodeWord) },
              ...requiresRow,
              { th: 'Contains', segs: contentsOf(g.contains) },
              ...(zoneCount ? [{ th: 'Zones', segs: [String(zoneCount)] }] : []),
              { th: 'New in Forever', segs: [g.new_in_forever ? 'Yes' : 'No'] },
              { sub: 'Database' },
              { th: 'Item ID', segs: [String(m.item_id)] },
              objectIds,
              { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
            ],
          }
          : {
            name: g.name,
            rows: [
              { th: 'Type', segs: [D.link(P), ` ${nodeWord}`] },
              ...requiresRow,
              { th: 'Contains', segs: contentsOf(g.contains) },
              ...(zoneCount ? [{ th: 'Zones', segs: [String(zoneCount)] }] : []),
              { th: 'New in Forever', segs: [g.new_in_forever ? 'Yes' : 'No'] },
              { sub: 'Database' },
              objectIds,
            ],
          },
        intro: [{ p: m ? [...itemSentence(m), ...nodeSentence, ...(item.how.length ? [' ', ...item.how] : []), ...(m.note ? [' ' + m.note] : [])] : nodeSentence }],
        sections: [
          D.section('Skill', 'Skill', noSkill ? [{ p: [p.node_skill_note] }] : [{ p: [D.skill(g.req)] }, { key: 'skill' }, { p: [p.skill_up_rule] }]),
          D.section('Locations', 'Locations', !mapped && p.node_locations_note ? [{ p: [p.node_locations_note] }, { p: [`Object ID${g.objs.length > 1 ? 's' : ''}: `, ...D.join(g.objs.map((o) => [D.ext(wowhead('object', o.object_id), o.object_id)]))] }] : [
            { p: [`Each object ID is a separate spawn set. Wowhead's tooltip data maps only the zone where an object spawns most so far. That zone changes as Wowhead collects more data, so zones it mapped in earlier fetches are kept too${anyOld ? ' (marked with the date they were mapped)' : ''}. ${g.name} may also appear in zones not listed here.`] },
            D.table(['Zone', 'Zone level', 'Spawn points', 'Object ID'], sets.map((o) => [
              D.cell([...zoneSegs(o.zone_id, o.zone), ...(o.current ? [] : [D.unknown(` (mapped ${o.seen})`)])]), D.cell(D.val(o.zone_level), 'num'), D.cell(D.val(o.spawn_count), 'num'),
              D.cell([D.ext(wowhead('object', o.object_id), o.object_id)], 'num'),
            ])),
            ...spawnMaps(g),
          ]),
          D.section('Contents', 'Contents', g.contains.length
            ? [{ p: [p.nodes_contents_basis] }, { ul: g.contains.map((id) => matLink(id)) }]
            : [{ p: [`What this ${nodeWord} contains is not known yet.`] }]),
          ...(item ? item.sections : []),
        ],
      },
    });
  }

  // ----- Material pages (materials without a node of the same name, and not shown on a page elsewhere) -----
  const nodeNames = new Set(groups.map((g) => g.name));
  for (const m of p.materials.filter((x) => !nodeNames.has(x.name) && ctx.ownsPage(x, P))) {
    const { how, sections } = itemSections(m, null);
    out.push({
      title: m.name,
      component: Doc(),
      props: {
        title: m.name, tab: 'Item',
        infobox: {
          name: m.name,
          image: itemImage(m),
          rows: [
            ...itemRows(m),
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [...itemSentence(m), ...how, ...(m.note ? [' ' + m.note] : [])] }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Recipe tables, by rank; on the profession page or on their own page -----
  const recipes = (p.recipes || []).filter(() => !p.recipe_section);
  const ownPage = recipes.length > RECIPES_INLINE;
  const recipesTitle = `${P} recipes`;
  const byRank = RANKS.map(([rank]) => [rank, recipes.filter((r) => rankOf(r) === rank)]).filter(([, rs]) => rs.length);
  const recipeIntro = [
    `Recipes are sorted by the skill they need or, where that is not known, by the skill at which they turn yellow. The skill colours come from the Forever client: orange always gives a skill point, yellow usually does, green rarely does and grey never does. A "?" means the client does not record the skill a trainer recipe needs (only recipe items carry it). `,
    ...(recipes.some((r) => r.new_in_forever) ? ['Recipes marked ', D.tag('New in Forever'), ' are not in Classic. '] : []),
  ];
  const rankTables = (h) => byRank.flatMap(([rank, rs]) => [
    { [h]: [`${rank} (${rs.length})`], id: `${rank}_recipes` },
    D.table(RECIPE_HEAD, rs.map(recipeRow)),
  ]);
  const learnedCount = (k) => recipes.filter((r) => r.learned === k).length;
  if (ownPage) {
    out.push({
      title: recipesTitle,
      component: Doc(),
      props: {
        title: recipesTitle, tab: 'Guide',
        intro: [
          { p: ['Every ', D.link(P), ` recipe in the WoW Forever client: ${recipes.length} in all, ${recipes.filter((r) => r.new_in_forever).length} of them new in Forever. ${learnedCount('item')} are taught by recipe items, ${learnedCount('trainer')} by trainers and ${learnedCount('profession')} are known as soon as the profession is learned.`] },
          { p: recipeIntro },
          { key: 'skill' },
        ],
        sections: byRank.map(([rank, rs]) => D.section(`${rank}_recipes`, `${rank} (${rs.length})`, [D.table(RECIPE_HEAD, rs.map(recipeRow))])),
      },
    });
  }

  // ----- Profession page -----
  const byKind = (k) => p.materials.filter((m) => m.kind === k);
  const anySkill = groups.some((g) => g.req != null);
  const anyZone = groups.some((g) => g.objs.some((o) => o.zone));
  const sourceOf = (m) => {
    const ns = groups.filter((g) => g.contains.includes(m.item_id));
    if (ns.length) return D.join(ns.map((g) => [D.link(g.name)]));
    const rs = [...ctx.madeBy(m.item_id).map((x) => x.r), ...plannedMadeBy(m.item_id)];
    if (m.skinned) return ['Skinning', ...(rs.length ? [`; ${rs.map((r) => r.name).join(', ')}`] : [])];
    if (m.kind === 'leather') return [D.i('Drops (not skinned)')];
    return rs.length ? [rs.map((r) => r.name).join(', ')] : ['–'];
  };
  const idx = index.groups.flatMap((g) => g.professions).find((x) => x.name === P) || {};
  const planned = (p.recipes_unresearched || []).map((r) => [D.b(r.name), ` (${P} ${r.required_skill}): ${r.note}`]);
  const cs = p.creature_skill;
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
          { th: 'Tool', segs: p.tools.length ? D.join(p.tools.map((t) => matLink(t.item_id, t.name))) : ['–'] },
          { th: 'Used by', segs: idx.feeds?.length ? D.join(idx.feeds.map((f) => (withPages.has(f) ? [D.link(f)] : [f]))) : ['–'] },
          ...(groups.length ? [{ th: `${cap(p.node_word || 'node')}s`, segs: [String(groups.length)] }] : []),
          ...(p.recipes?.length ? [{ th: 'Recipes', segs: ownPage ? [D.link(recipesTitle, null, String(recipes.length))] : [String(p.recipes.length)] }] : []),
        ],
      },
      // Research summaries start with the same "<P> is a gathering profession." sentence: drop it here
      intro: [{ p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary.replace(/^\S.*? is an? \w+ profession\. /, '')}`] }],
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from a ${P.toLowerCase()} trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note || 'Maximum skill comes from the Forever spell tooltips. The skill and level needed to train each rank are the Classic values and have not been confirmed for Forever.'] },
          (p.tools.length || p.abilities.length) && { ul: [
            ...p.tools.map((t) => [...matLink(t.item_id, t.name), `: ${t.note}`]),
            ...p.abilities.map((a) => [D.b(a.name), ' (', D.ext(wowhead('spell', a.spell_id), `spell ${a.spell_id}`), `): ${a.note}`]),
          ] },
        ]),
        // Skinning: what a corpse needs depends on the creature's level, not on a node
        cs && D.section('Creatures', 'Skinning creatures', [
          { p: [cs.intro] },
          D.table(['Creature level', 'Skill needed', 'Skill-up'], cs.levels.map((x) => [D.cell([x.level], 'num'), D.cell([String(x.skill)], 'num'), D.cell([D.skill(x.skill)])])),
          { key: 'skill' },
          { p: [cs.basis] },
          { h3: ['What creatures give'], id: 'Leather_by_level' },
          { p: [cs.leather_intro] },
          D.table(['Creature level', 'Gives'], cs.leather.map((x) => [D.cell([x.levels], 'num'), D.cell(D.join(x.item_ids.map((id) => matLink(id))))])),
        ]),
        // Columns only when some node has the data: fishing pools have no required skill and no mapped zones
        groups.length && D.section('Nodes', p.nodes_label || `${P} nodes`, [
          { p: [p.nodes_intro ? `${p.nodes_intro} ${p.nodes_contents_basis}` : `Nodes are listed by required skill. The colours show which skill levels a node still gives skill points at. Zones are the ones where each node spawns (spawn points in brackets), most first. ${p.nodes_contents_basis}`] },
          D.table([cap(p.node_word || 'node'), ...(anySkill ? ['Requires', 'Skill-up'] : []), 'Contains', ...(anyZone ? ['Zones'] : [])], groups.map((g) => [
            D.cell([D.link(g.name), ...newTags(g)]),
            ...(anySkill ? [D.cell(D.val(g.req), 'num'), D.cell([D.skill(g.req)])] : []),
            D.cell(contentsOf(g.contains)),
            ...(anyZone ? [D.cell(zonesOf(g))] : []),
          ])),
          anySkill && { key: 'skill' },
        ]),
        // Recipes the gathering profession itself has (Mining's Smelting); described in the research file
        p.recipe_section && D.section(p.recipe_section.id, p.recipe_section.label, [
          { p: [p.recipe_section.intro] },
          D.table(RECIPE_HEAD, [...p.recipes].sort((a, b) => recipeKey(a) - recipeKey(b)).map(recipeRow)),
          { key: 'skill' },
          planned.length && { p: ['New in Forever, from fan guides and not yet confirmed on Wowhead:'] },
          planned.length && { ul: planned },
        ]),
        recipes.length && D.section('Recipes', 'Recipes', ownPage
          ? [
            { p: [`${P} has ${recipes.length} recipes in the Forever client, ${recipes.filter((r) => r.new_in_forever).length} of them new in Forever. They are listed with their reagents, skill colours and where they are learned on `, D.link(recipesTitle), '.'] },
            D.table(['Rank', 'Recipes', 'New in Forever', 'Taught by recipe items'], byRank.map(([rank, rs]) => [
              D.cell([D.link(recipesTitle, null, rank)]), D.cell([String(rs.length)], 'num'),
              D.cell([String(rs.filter((r) => r.new_in_forever).length)], 'num'), D.cell([String(rs.filter((r) => r.learned === 'item').length)], 'num'),
            ])),
            { h3: ['New in Forever'], id: 'New_recipes' },
            { p: ['The highest new recipes:'] },
            D.table(RECIPE_HEAD, recipes.filter((r) => r.new_in_forever).sort((a, b) => recipeKey(b) - recipeKey(a)).slice(0, 15).map(recipeRow)),
          ]
          : [{ p: recipeIntro }, ...rankTables('h3'), { key: 'skill' }]),
        D.section('Materials', 'Materials', [
          ...MATERIAL_KINDS.filter((k) => byKind(k).length).flatMap((k) => [
            { h3: [cap(KIND_PLURAL[k] || `${KIND_WORD[k]}s`)], id: cap(KIND_PLURAL[k] || `${k}s`).replace(/[ ,]+/g, '_') },
            D.table(['Item', 'Item level', 'Sells for', 'Source'], byKind(k).map((m) => [
              D.cell([...matLink(m.item_id, m.name), ...newTags(m)]),
              D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)), D.cell(sourceOf(m)),
            ])),
          ]),
          p.materials_note && { p: [p.materials_note] },
          !p.materials.some((m) => MATERIAL_KINDS.includes(m.kind)) && { p: ['Its reagents are listed under the professions that gather or make them.'] },
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([D.b(c.name ?? '?')]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell(c.kind === 'blueprint'
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
              : ['Learned with the profession']),
          ])),
        ]),
        p.other_items.length && D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
        D.section('Research_notes', 'Research notes', [
          ...(p.conflicts.length ? [{ p: ['Where sources disagree:'] }, { ul: p.conflicts.map((c) => [c]) }] : [{ p: ['No sources disagreed.'] }]),
          ...(p.gaps.length ? [{ p: ['Not researched yet:'] }, { ul: p.gaps.map((g) => [g]) }] : []),
        ]),
        D.section('Sources', 'Sources', [{ ul: p.sources.map((s) => [D.ext(s.url, s.name), ...(s.used_for ? [` – ${s.used_for}`] : [])]) }]),
      ].filter(Boolean),
    },
  });
  return out;
}

// ---------- Hub ----------
function hub(index, withPages) {
  const sections = index.groups.map((g) => D.section(cap(g.kind), g.title, [
    { p: [g.blurb] },
    D.table(['Profession', 'Summary', 'Supplies', 'Camp features (skill)'], g.professions.map((x) => [
      D.cell([...iconSeg(x.icon), ...(withPages.has(x.name) ? [D.link(x.name)] : [x.name, ' ', D.unknown('(page not written yet)')])]),
      D.cell([x.summary]),
      D.cell(x.feeds.length ? D.join(x.feeds.map((f) => (withPages.has(f) ? [D.link(f)] : [f]))) : ['–']),
      D.cell([x.camp.join(', ')]),
    ])),
  ]));
  sections[sections.length - 1].blocks.push({ p: ['Camp features and the skill each needs come from the Forever blueprint items on Wowhead.'] });
  return {
    title: 'Professions',
    component: Doc(),
    props: {
      title: 'Professions', tab: 'Guide',
      intro: [
        { p: [D.b('Professions'), ' are trade skills. Each character can learn two primary professions, which are the gathering and production professions, and all three secondary professions. Professions are levelled from 1 to 300 in four ranks: Apprentice, Journeyman, Expert and Artisan.'] },
        { p: ['WoW Forever adds camp features to every profession. These are placeable objects such as a Rock Garden or a Greenhouse, learned from blueprints that drop in the world and in dungeons. It also adds new materials, such as Heavy Thorium Ore, and new top-level recipes.'] },
      ],
      sections,
    },
  };
}

// Titles of the other page sources that a material could share (a material named like a dungeon item links
// to that page instead of getting its own). Quests are left out: they add "(quest)" to clashing titles.
let others = null;
function otherTitles() {
  if (!others) {
    const { collectPages } = require('../build/render');
    others = new Map(collectPages({ sources: ['zones', 'classes', 'dungeons', 'riding'] }).filter((x) => x.title).map((x) => [x.title.toLowerCase(), x.title]));
  }
  return others;
}

function groupNodes(p) {
  const nodeGroups = new Map();
  for (const n of p.nodes || []) {
    if (!nodeGroups.has(n.name)) nodeGroups.set(n.name, []);
    nodeGroups.get(n.name).push(n);
  }
  return [...nodeGroups.entries()].map(([name, objs]) => ({
    name,
    objs: objs.sort((a, b) => (b.spawn_count || 0) - (a.spawn_count || 0)),
    req: objs[0].required_skill ?? null,
    contains: [...new Set(objs.flatMap((o) => o.contains))],
    variant: objs[0].variant,
    new_in_forever: objs.some((o) => o.new_in_forever),
  })).sort((a, b) => a.req - b.req || a.name.localeCompare(b.name));
}

// Every zone a node's objects were mapped in: each object's current main zone, then the zones earlier fetches mapped
// (other_zones: Wowhead moves an object's main zone as data comes in, and the earlier zone is still a real one)
const spawnSets = (objs) => objs.flatMap((o) => [
  { ...o, current: true },
  ...(o.other_zones || []).map((z) => ({ object_id: o.object_id, ...z, current: false })),
]);

// What every profession page needs to know about the others: which page each item has, and every recipe
function context(index, files) {
  const withPages = new Set(files.map((p) => p.profession));
  const icons = json('icons.json');
  const groups = new Map(files.map((p) => [p, groupNodes(p)]));
  const recipes = files.flatMap((p) => (p.recipes || []).map((r) => ({ P: p.profession, r })));
  const camps = files.flatMap((p) => (p.camp || []).map((c) => ({ P: p.profession, c })));
  // Item names and qualities from everything the research knows, for items without a page
  const names = new Map(), quality = new Map();
  const note = (id, name, q) => { if (name && !names.has(id)) names.set(id, name); if (q && !quality.has(id)) quality.set(id, q); };
  for (const p of files) for (const m of p.materials) note(m.item_id, m.name, m.quality);
  for (const { r } of recipes) {
    if (r.creates) note(r.creates.item_id, r.creates.name, r.creates.quality);
    for (const x of r.reagents || []) note(x.item_id, x.name);
    for (const x of r.recipe_items || []) note(x.item_id, x.name, x.quality);
  }
  // Page titles: node pages first (a material with its node's name shares the node page), then materials, in
  // hub order. A title another page source has, or an earlier profession took, gets no second page.
  const taken = new Set([...otherTitles().keys()]);
  const pageOf = new Map(); // item id -> title
  const owner = new Map(); // item id -> profession that writes its page
  for (const p of files) for (const g of groups.get(p)) taken.add(g.name.toLowerCase());
  for (const p of files) {
    const nodeNames = new Set(groups.get(p).map((g) => g.name));
    for (const m of p.materials) {
      if (!m.name || pageOf.has(m.item_id)) continue;
      if (nodeNames.has(m.name)) { pageOf.set(m.item_id, m.name); owner.set(m.item_id, p.profession); continue; }
      if (taken.has(m.name.toLowerCase())) continue;
      taken.add(m.name.toLowerCase());
      pageOf.set(m.item_id, m.name);
      owner.set(m.item_id, p.profession);
    }
  }
  const itemLink = (id, name) => {
    const nm = name ?? names.get(id) ?? `item ${id}`;
    const cls = 'q-' + (quality.get(id) || 'common');
    const ic = iconSeg(icons[id]);
    if (pageOf.has(id)) return [...ic, D.link(pageOf.get(id), cls)];
    const other = otherTitles().get(nm.toLowerCase());
    if (other) return [...ic, D.link(other, cls)];
    return [...ic, D.ext(wowhead('item', id), nm)];
  };
  return {
    index, withPages, itemLink,
    groupsOf: (p) => groups.get(p),
    ownsPage: (m, P) => owner.get(m.item_id) === P && pageOf.get(m.item_id) === m.name,
    madeBy: (id) => recipes.filter((x) => x.r.creates?.item_id === id),
    usedBy: (id) => recipes.filter((x) => x.r.reagents?.some((y) => y.item_id === id)),
    campUses: (id) => camps.filter((x) => x.c.build_reagents?.some((y) => y.item_id === id)),
  };
}

function pages() {
  const index = json('professions/index.json');
  const all = index.groups.flatMap((g) => g.professions);
  // Every profession with a research file gets pages, so links to it are never broken
  const files = all.filter((p) => p.file).map((p) => json(`professions/${p.file}`));
  const ctx = context(index, files);
  return [hub(index, ctx.withPages), ...files.flatMap((p) => profession(p, ctx))];
}

module.exports = { pages };
