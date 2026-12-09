// Tailoring pages from research/professions/tailoring.json, as JSON page models for src/pages/Doc.vue:
//   Tailoring     training, specialisations, recipes by skill bracket (trainer recipes and pattern items, Classic
//                 and new in Forever), materials, camp features, research notes
//   <Material>    cloth, bolts, thread, spider silk and dyes: item infobox, how it is made, what uses it
// The gathering-profession renderer in ../professions.js is built around nodes; a production profession needs
// recipe tables instead, so Tailoring has its own module. professions.js calls pages() when the research file is
// tailoring.json.
//
// Recipes come from two lists in the research file:
//   recipes[]       Classic recipes, one per spell (spell tooltip: reagents, result). Skill is the Classic value
//                   unless a pattern item gives the Forever value.
//   recipe_items[]  pattern items (item tooltip: required skill, the item it teaches, reagents, drop). Classic
//                   patterns point at their recipe with classic_spell_id; the rest are new in Forever.
// Reagents and results link to a page only when the wiki has one (a dungeon item, or a material of a profession
// with a research file); otherwise they are shown by name.
const fs = require('fs');
const path = require('path');
const { json, ROOT, dungeonFiles } = require('../research');
const { cap, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const BRACKETS = [[1, 74, 'Apprentice (1–74)'], [75, 149, 'Journeyman (75–149)'], [150, 224, 'Expert (150–224)'], [225, 300, 'Artisan (225–300)']];
const KINDS = { cloth: ['cloth', 'Cloth'], bolt: ['bolt of cloth', 'Bolts'], thread: ['thread', 'Thread'], silk: ['spider silk', 'Spider silk'], dye: ['dye', 'Dyes'] };

// Titles other page sources write, so reagents and results can link to them
function knownTitles(index) {
  const titles = new Set();
  for (const f of dungeonFiles()) for (const it of json(f).items || []) if (it.name) titles.add(it.name);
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
  const titles = knownTitles(index);
  const icons = json('icons.json');
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const itemSegs = (id, name, quality) => {
    const m = mat.get(id);
    const icon = m?.icon || icons[id];
    const cls = 'q-' + (m?.quality || quality || 'common');
    return [...iconSeg(icon), titles.has(name) ? D.link(name, cls) : D.q(m?.quality || quality || 'common', name)];
  };
  const counted = (r) => [...itemSegs(r.item_id, r.name, r.quality), ...(r.count > 1 ? [` ×${r.count}`] : [])];

  // ----- One list of recipes: Classic spells, then the pattern items they have, then Forever-only patterns -----
  const patternsBySpell = new Map();
  for (const it of p.recipe_items.filter((x) => x.classic_spell_id && x.name)) {
    if (!patternsBySpell.has(it.classic_spell_id)) patternsBySpell.set(it.classic_spell_id, []);
    patternsBySpell.get(it.classic_spell_id).push(it);
  }
  // Some Classic recipes are taught on Forever by a new pattern item (Pattern: Stormcloth Pants 254681): a Forever
  // pattern that makes the same item as a Classic recipe belongs to that recipe, not to a new one
  const classicByResult = new Map(p.recipes.filter((r) => r.creates).map((r) => [r.creates.item_id, r]));
  for (const it of p.recipe_items.filter((x) => x.new_in_forever && x.name && classicByResult.has(x.creates?.item_id))) {
    const id = classicByResult.get(it.creates.item_id).spell_id;
    if (!patternsBySpell.has(id)) patternsBySpell.set(id, []);
    patternsBySpell.get(id).push({ ...it, reissued: true });
  }
  // A Classic spell whose tooltip no longer names a result, and whose pattern item is not on Forever, is treated
  // as retired (the Stormcloth spells: Forever teaches those items with new patterns and spells)
  const retired = p.recipes.filter((r) => !r.creates && !(patternsBySpell.get(r.spell_id) || []).length);
  const all = [
    ...p.recipes.filter((r) => !retired.includes(r)).map((r) => {
      const pats = patternsBySpell.get(r.spell_id) || [];
      const fromItem = pats.find((x) => x.required_skill != null);
      return {
        key: `s${r.spell_id}`, name: r.name, icon: r.icon, skill: fromItem ? fromItem.required_skill : r.required_skill,
        basis: fromItem ? 'pattern' : r.skill_basis, colours: r.skill_colours, reagents: r.reagents || [], creates: r.creates,
        spell_id: r.spell_id, patterns: pats, trainer: r.source?.type === 'trainer' && !pats.length, new_in_forever: false, description: r.description,
      };
    }),
    ...p.recipe_items.filter((x) => x.new_in_forever && x.name && !classicByResult.has(x.creates?.item_id)).map((it) => ({
      key: `i${it.item_id}`, name: it.name.replace(/^Pattern: /, ''), icon: icons[it.creates?.item_id], skill: it.required_skill, basis: 'pattern',
      colours: null, reagents: it.reagents || [], creates: it.creates ? { ...it.creates, count: 1 } : null,
      spell_id: it.teaches_spell_id, patterns: [it], trainer: false,
      // A new pattern for an item that existed before Forever (Stormcloth Pants 10010) is not a new item
      new_in_forever: !(it.creates && it.creates.item_id < 248000), new_pattern: !!(it.creates && it.creates.item_id < 248000),
    })),
  ].sort((a, b) => (a.skill ?? 999) - (b.skill ?? 999) || a.name.localeCompare(b.name));

  const sourceSegs = (r) => {
    if (r.trainer) return ['Trainer'];
    if (!r.patterns.length) return [D.unknown('Classic pattern, not on Forever Wowhead')];
    return D.join(r.patterns.map((it) => [
      titles.has(it.name) ? D.link(it.name, 'q-' + (it.quality || 'common')) : D.ext(wowhead('item', it.item_id), it.name),
      ...(it.reissued ? [' (new Forever pattern)'] : []),
      ...(it.dropped_by ? [` (dropped by ${it.dropped_by.npc}${it.dropped_by.drop_chance_pct != null ? `, ${it.dropped_by.drop_chance_pct}%` : ''})`] : []),
    ]), '; ');
  };
  const RECIPE_HEAD = ['Recipe', 'Skill', 'Skill-up (yellow / green / grey)', 'Reagents', 'Creates', 'Source'];
  const recipeRow = (r) => [
    D.cell([...iconSeg(r.icon), r.spell_id ? D.ext(wowhead('spell', r.spell_id), r.name) : r.name, ...(r.new_in_forever ? [D.tag('New in Forever')] : r.new_pattern ? [D.tag('New pattern')] : [])]),
    D.cell([...D.val(r.skill), ...(r.basis === 'classic' ? ['*'] : [])], 'num'),
    D.cell(r.colours ? [`${r.colours.yellow} / ${r.colours.green} / ${r.colours.grey}`] : [D.unknown()], 'num'),
    D.cell(r.reagents.length ? D.join(r.reagents.map(counted)) : [D.unknown('not on Wowhead yet')]),
    D.cell(r.creates ? counted(r.creates) : [D.unknown('not on Wowhead yet')]),
    D.cell(sourceSegs(r)),
  ];
  const SKILL_NOTE = { p: ['Skill marked * is the Classic value (from AtlasLoot Classic data) and is not confirmed for Forever; unmarked skills come from the Forever pattern item. Skill-up colours are Classic values: a recipe is orange from its skill, then yellow, green and grey at the levels shown. Recipe names link to Wowhead.'] };

  const out = [];

  // ----- Material pages -----
  const madeBy = (id) => all.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => all.filter((r) => r.reagents.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  for (const m of p.materials.filter((x) => x.name)) {
    const q = m.quality || 'common';
    const [word] = KINDS[m.kind] || [m.kind];
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const how = made.length ? [' It is made with ', D.link(P), ' (', ...D.andList(made.map((r) => [r.name])), ').'] : [];
    const sections = [
      made.length && D.section('Created_by', 'Created by', [D.table(RECIPE_HEAD, made.map(recipeRow)), SKILL_NOTE]),
      m.dropped_by && D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}. The tooltip API gives only one source.`] }]),
      (used.length || camp.length) && D.section('Used_for', `Used in ${P}`, [
        used.length && { p: [`${used.length} ${P} recipe${used.length === 1 ? '' : 's'} use${used.length === 1 ? 's' : ''} it.`] },
        used.length && D.table(RECIPE_HEAD, used.map(recipeRow)),
        used.length && SKILL_NOTE,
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
            { th: 'Type', segs: [cap(word)] },
            { th: 'Item level', segs: D.val(m.item_level) },
            { th: 'Max stack', segs: D.val(m.max_stack) },
            { th: 'Sell price', segs: D.val(m.sell_price) },
            { th: 'Profession', segs: [D.link(P)] },
            { th: 'New in Forever', segs: [m.new_in_forever ? 'Yes' : 'No'] },
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [D.b(m.name), ` is ${/^[aeiou]/i.test(m.quality || word) ? 'an' : 'a'} `, ...(m.quality ? [D.q(q, q), ' '] : []), `${word} used as a crafting reagent.`, ...(m.new_in_forever ? [' It is new in WoW Forever.'] : []), ...how, ...(m.note ? [' ' + m.note] : [])] }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const newCount = all.filter((r) => r.new_in_forever).length;
  const families = p.new_recipe_families || [];
  out.push({
    title: P,
    component: Doc(),
    props: {
      title: P, tab: 'Profession', toc: true,
      infobox: {
        name: P,
        image: { cls: 'item-icon', label: `${P} icon`, src: iconExists(p.icon) ? `/assets/icons/${p.icon}.jpg` : null },
        rows: [
          { th: 'Type', segs: [`${cap(p.kind)} profession`] },
          { th: 'Maximum skill', segs: [String(p.ranks[p.ranks.length - 1].max_skill)] },
          { th: 'Recipes', segs: [`${all.length} (${newCount} new in Forever)`] },
          { th: 'Specialisations', segs: [p.specialisations?.found ? 'Yes' : 'None found'] },
          { th: 'Camp features', segs: [p.camp.map((c) => `${c.name} (${c.required_skill ?? '?'})`).join(', ')] },
        ],
      },
      intro: [{ p: [D.b(P), ` is a ${p.kind} `, D.link('Professions', null, 'profession'), ` in WoW Forever. ${p.summary}`] }],
      sections: [
        D.section('Training', 'Training', [
          { p: [`${P} is learned from a ${P.toLowerCase()} trainer in rank order. Each rank raises the maximum skill by 75.`] },
          D.table(['Rank', 'Skill', 'Requires', 'Spell'], p.ranks.map((r, i) => [
            D.cell([D.b(r.rank)]), D.cell([`1–${r.max_skill}`], 'num'),
            D.cell(i === 0 ? ['None'] : [`${P} `, ...D.val(r.requires_skill), ', level ', ...D.val(r.requires_level)]),
            D.cell([D.ext(wowhead('spell', r.spell_id), r.spell_id)], 'num'),
          ])),
          { p: [p.ranks_note || 'Maximum skill comes from the Forever spell tooltips. The skill and level needed to train each rank are the Classic values and have not been confirmed for Forever.'] },
        ]),
        D.section('Specialisations', 'Specialisations', [{ p: [p.specialisations?.note || 'Not researched yet.'] }]),
        D.section('New_in_Forever', 'New in Forever', [
          { p: [`WoW Forever adds ${p.recipe_items.filter((x) => x.new_in_forever).length} Tailoring pattern items found on Wowhead. ${newCount} of them make items that are new in Forever (marked New in Forever in the tables below); the rest (marked New pattern) are new patterns for Classic items. They come in families:`] },
          { ul: families.map((f) => [D.b(f.name), ` (${f.skill}): ${f.note}`]) },
        ]),
        ...BRACKETS.map(([lo, hi, label]) => {
          const rs = all.filter((r) => r.skill != null && r.skill >= lo && r.skill <= hi);
          return D.section(`Recipes_${lo}`, `Recipes: ${label}`, [D.table(RECIPE_HEAD, rs.map(recipeRow)), SKILL_NOTE]);
        }),
        all.some((r) => r.skill == null) && D.section('Recipes_unknown', 'Recipes with unknown skill', [D.table(RECIPE_HEAD, all.filter((r) => r.skill == null).map(recipeRow))]),
        D.section('Materials', 'Materials', [
          { p: ['Cloth drops from humanoids and is sewn into bolts; thread and most dyes are sold by trade supplies vendors. Other professions\' reagents (leather, essences, bars, herbs) are covered on those professions\' pages.'] },
          ...Object.entries(KINDS).filter(([k]) => p.materials.some((m) => m.kind === k && m.name)).flatMap(([k, [, label]]) => [
            { h3: [label], id: label.replace(/ /g, '_') },
            D.table(['Item', 'Item level', 'Sells for', 'Made by', 'Used in'], p.materials.filter((m) => m.kind === k && m.name).map((m) => [
              D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...(m.new_in_forever ? [D.tag('New in Forever')] : [])]),
              D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
              D.cell(madeBy(m.item_id).length ? [madeBy(m.item_id).map((r) => r.name).join(', ')] : ['–']),
              D.cell([`${usedBy(m.item_id).length} recipes`], 'num'),
            ])),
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
              ? [`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]
              : ['Learned with the profession']),
          ])),
          p.camp_note && { p: [p.camp_note] },
        ]),
        D.section('Research_notes', 'Research notes', [
          retired.length && { p: ['Classic recipes left out of the tables: their spell tooltips on Forever name no result and their Classic patterns are not on Forever Wowhead. ', ...D.andList(retired.map((r) => [D.ext(wowhead('spell', r.spell_id), r.name)])), '.'] },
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
