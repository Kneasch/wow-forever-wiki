// Leatherworking pages from research/professions/leatherworking.json, as JSON page models for src/pages/Doc.vue:
//   Leatherworking   training, specialisations, every recipe by skill bracket (reagents, result, source),
//                    Forever's pattern sets, materials, camp features, research notes
//   <Material>       e.g. Cured Light Hide, Fel Leather: item infobox, what makes it, what uses it
// A production profession has recipes instead of nodes, so it does not use the gathering-profession
// generator in src/data/professions.js; that file calls this one because research/professions/index.json
// names leatherworking.json (see the hook at the end of professions.js).
// Reagents owned by other professions (leathers and hides from Skinning, thread and cloth from Tailoring, ...)
// are linked only when a page with that title exists, so links never break while those pages are unwritten.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('../research');
const { cap, article, wowhead } = require('../../lib/wiki');
const D = require('../../lib/doc');

const Doc = () => require('../../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const money = (c) => {
  if (c == null) return '?';
  const g = Math.floor(c / 10000), s = Math.floor((c % 10000) / 100), k = c % 100;
  return [g && `${g}g`, s && `${s}s`, k && `${k}c`].filter(Boolean).join(' ') || '0c';
};
const BRACKETS = [
  { id: 'Apprentice', label: 'Apprentice recipes (1–74)', from: 1, to: 74 },
  { id: 'Journeyman', label: 'Journeyman recipes (75–149)', from: 75, to: 149 },
  { id: 'Expert', label: 'Expert recipes (150–224)', from: 150, to: 224 },
  { id: 'Artisan', label: 'Artisan recipes (225–299)', from: 225, to: 299 },
  { id: 'Skill_300', label: 'Skill 300 recipes', from: 300, to: 300 },
];
const KIND_WORD = { hide: 'cured hide', leather: 'leather', salt: 'salt', kit: 'armor kit', catalyst: 'crafting reagent', tool: 'tool' };
const KIND_TABLE = [['hide', 'Cured hides'], ['leather', 'Leather'], ['salt', 'Salt'], ['kit', 'Armor kits'], ['catalyst', 'Camp reagents'], ['tool', 'Tools']];

// Titles of every other page on the wiki, so reagents and crafted items owned by other page sources can be
// linked when they have a page. Read lazily: render.js requires professions.js, which requires this file.
// The nested collectPages() runs this generator again; that run links nothing, which does not change its titles.
let titleCache = null;
let busy = false;
function otherTitles() {
  if (titleCache) return titleCache;
  if (busy) return new Set();
  busy = true;
  try {
    const { collectPages } = require('../../build/render');
    titleCache = new Set(collectPages({ sources: ['zones', 'professions', 'classes', 'dungeons', 'quests', 'riding'] }).map((p) => p.title));
  } finally { busy = false; }
  return titleCache;
}

function pages(p, withPages) {
  const P = p.profession;
  const out = [];
  const own = new Map(p.materials.map((m) => [m.item_id, m]));
  const ownTitles = new Set(p.materials.map((m) => m.name));
  const titles = otherTitles();
  const hasPage = (name) => ownTitles.has(name) || titles.has(name);
  const info = (id) => own.get(id) || p.reagent_items?.[id] || null;
  // An item by ID: icon, name in its quality colour, linked when it has a page
  const item = (id, fallback) => {
    const x = info(id);
    const name = x?.name ?? fallback ?? `item ${id}`;
    const q = 'q-' + (x?.quality || 'common');
    return [...iconSeg(x?.icon), hasPage(name) ? D.link(name, q) : { q: x?.quality || 'common', text: name }];
  };
  const counted = (r) => [...item(r.item_id, r.name), ...(r.count > 1 ? [` ×${r.count}`] : [])];
  const createdSeg = (r) => {
    if (!r.creates) return [D.unknown()];
    const x = info(r.creates.item_id);
    const q = r.creates_quality || x?.quality || 'common';
    const name = r.creates.name;
    return [...iconSeg(x?.icon || r.icon), hasPage(name) ? D.link(name, 'q-' + q) : D.q(q, name), ...(r.creates.count > 1 ? [` ×${r.creates.count}`] : [])];
  };
  const itemNote = (r) => [r.creates_slot, r.creates_item_level && `item level ${r.creates_item_level}`, r.creates_required_level && `requires level ${r.creates_required_level}`].filter(Boolean).join(', ');
  const patternSeg = (pt) => [
    ...iconSeg(pt.icon || 'inv_scroll_06'),
    hasPage(pt.name) ? D.link(pt.name, 'q-' + (pt.quality || 'common')) : D.ext(wowhead('item', pt.item_id), pt.name),
    ...(pt.dropped_by ? [`, dropped by ${pt.dropped_by.npc}${pt.dropped_by.drop_chance_pct != null ? ` (${pt.dropped_by.drop_chance_pct}%)` : ''}`] : []),
    ...(pt.requirements?.length ? [`. ${pt.requirements.join(' ')}`] : []),
  ];
  const sourceSeg = (r) => {
    if (r.source.type === 'starter') return ['Learned with the profession'];
    if (r.source.type === 'trainer') return [`Trainer (${money(r.source.cost_copper)})`];
    return D.join((r.patterns || []).map(patternSeg), '; ');
  };
  const recipeName = (r) => [
    D.ext(wowhead('spell', r.spell_id), r.name),
    ...(r.new_in_forever ? [D.tag('New in Forever')] : []),
    ...(r.specialisation ? [D.tag(r.specialisation)] : []),
  ];
  const HEAD = ['Recipe', 'Skill', 'Reagents', 'Creates', 'Source'];
  const row = (r) => [
    D.cell(recipeName(r)),
    D.cell(D.val(r.required_skill), 'num', r.skill_basis === 'classic' ? 'Classic value, not confirmed for Forever' : 'From the pattern item on Wowhead Forever'),
    D.cell(r.reagents?.length ? D.join(r.reagents.map(counted)) : [D.unknown()]),
    D.cell([...createdSeg(r), ...(itemNote(r) ? [` (${itemNote(r)})`] : [])]),
    D.cell(sourceSeg(r)),
  ];
  const SHORT_HEAD = ['Recipe', 'Skill', 'Reagents', 'Creates'];
  const shortRow = (r) => [D.cell(recipeName(r)), D.cell(D.val(r.required_skill), 'num'), D.cell(D.join(r.reagents.map(counted))), D.cell(createdSeg(r))];

  // ----- Material pages -----
  const madeBy = (id) => p.recipes.filter((r) => r.creates?.item_id === id);
  const usedBy = (id) => p.recipes.filter((r) => r.reagents?.some((x) => x.item_id === id));
  const campUses = (id) => p.camp.filter((c) => c.build_reagents?.some((x) => x.item_id === id));
  for (const m of p.materials) {
    const made = madeBy(m.item_id), used = usedBy(m.item_id), camp = campUses(m.item_id);
    const q = m.quality || 'common';
    const word = KIND_WORD[m.kind] || m.kind;
    const how = made.length ? [' It is made with ', D.link(P), ' (', ...D.andList(made.map((r) => [`${r.name}, skill ${r.required_skill ?? '?'}`])), ').'] : [];
    const sections = [
      (made.length) && D.section('Created_by', 'Created by', [D.table(SHORT_HEAD, made.map(shortRow))]),
      m.dropped_by && D.section('Drops', 'Dropped by', [{ p: [`Wowhead lists it as dropped by ${m.dropped_by.npc}${m.dropped_by.drop_chance_pct != null ? ` (${m.dropped_by.drop_chance_pct}%)` : ''}.`] }]),
      (used.length || camp.length) && D.section('Used_for', `Used in ${P}`, [
        used.length && D.table(SHORT_HEAD, used.map(shortRow)),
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
            { sub: 'Database' },
            { th: 'Item ID', segs: [String(m.item_id)] },
            { th: 'Source', segs: [D.ext(wowhead('item', m.item_id), 'Wowhead')] },
          ],
        },
        intro: [{ p: [
          D.b(m.name), ` is ${article(m.quality || word)} `, ...(m.quality ? [D.q(q, q), ' '] : []), `${word}${m.kind === 'tool' ? '' : ` used in ${P.toLowerCase()}`}.`,
          ...(m.new_in_forever ? [' It is new in WoW Forever.'] : []), ...how, ...(m.note ? [' ' + m.note] : []),
        ] }],
        toc: sections.length > 1,
        sections,
      },
    });
  }

  // ----- Profession page -----
  const recipes = p.recipes;
  const newCount = recipes.filter((r) => r.new_in_forever).length;
  const patternCount = recipes.filter((r) => r.source.type === 'pattern').length;
  const trainerCount = recipes.filter((r) => r.source.type !== 'pattern').length;
  const sets = new Map();
  for (const r of recipes.filter((x) => x.new_in_forever)) {
    const key = r.set_group || null;
    if (!key) continue;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(r);
  }
  const otherReagents = new Map();
  for (const r of recipes) for (const x of r.reagents || []) if (!own.has(x.item_id)) otherReagents.set(x.item_id, (otherReagents.get(x.item_id) || 0) + 1);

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
          { th: 'Gathering partner', segs: withPages.has('Skinning') ? [D.link('Skinning')] : ['Skinning'] },
          { th: 'Specialisations', segs: [p.specialisations.map((s) => s.name.replace(/ Leatherworking$/, '')).join(', ')] },
          { th: 'Recipes', segs: [`${recipes.length} (${newCount} new in Forever)`] },
          { th: 'Camp features', segs: [p.camp.map((c) => c.name).join(', ')] },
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
          { p: [p.ranks_note] },
          ...(p.abilities.length ? [{ ul: p.abilities.map((a) => [D.b(a.name), ' (', D.ext(wowhead('spell', a.spell_id), `spell ${a.spell_id}`), `): ${a.note}`]) }] : []),
        ]),
        D.section('Specialisations', 'Specialisations', [
          { p: [p.specialisations_intro] },
          D.table(['Specialisation', 'Spell', 'Description (Wowhead Forever)', 'Classic recipes'], p.specialisations.map((s) => [
            D.cell([D.b(s.name)]), D.cell([D.ext(wowhead('spell', s.spell_id), s.spell_id)], 'num'), D.cell([s.description || '?']),
            D.cell(recipes.filter((r) => r.specialisation === s.name.replace(/ Leatherworking$/, '')).length
              ? D.join(recipes.filter((r) => r.specialisation === s.name.replace(/ Leatherworking$/, '')).map((r) => [r.name, ` (${r.required_skill})`]))
              : ['–']),
          ])),
          { p: [p.specialisations_note] },
        ]),
        D.section('Forever', 'What Forever changes', [{ ul: p.forever_changes.map((c) => [c]) }]),
        D.section('Recipes', 'Recipes', [
          { p: [`${recipes.length} recipes: ${trainerCount} from the trainer (or learned with the profession) and ${patternCount} from patterns, ${newCount} of them new in Forever. `,
            'Recipes are sorted by the skill they need. Skill comes from the pattern item on Wowhead Forever where there is one; trainer recipes show the Classic skill (hover the number to see which). ',
            'Reagents and results come from the Forever spell tooltips. Items link to their wiki page when there is one.'] },
          ...BRACKETS.flatMap((b) => {
            const rs = recipes.filter((r) => (r.required_skill ?? 0) >= b.from && (r.required_skill ?? 0) <= b.to);
            return rs.length ? [{ h3: [`${b.label}: ${rs.length}`], id: b.id }, D.table(HEAD, rs.map(row))] : [];
          }),
        ]),
        sets.size && D.section('Sets', 'Forever pattern sets', [
          { p: [p.sets_intro] },
          D.table(['Set', 'Patterns', 'Skill', 'Armor', 'How the patterns are learned'], [...sets.entries()].map(([name, rs]) => {
            const skills = [...new Set(rs.map((r) => r.required_skill))].sort((a, b) => a - b);
            const armor = [...new Set(rs.map((r) => (r.creates_slot || '').split(' ').pop()).filter(Boolean))];
            const how = [...new Set(rs.flatMap((r) => (r.patterns || []).map((pt) => (pt.requirements?.length ? pt.requirements.join(' ') : pt.dropped_by ? `Drop (e.g. ${pt.dropped_by.npc})` : 'Not on the tooltip'))))];
            return [D.cell([D.b(name)]), D.cell([String(rs.length)], 'num'), D.cell([skills.join(', ')], 'num'), D.cell([armor.join(', ') || '?']), D.cell([how.slice(0, 3).join(' / ') + (how.length > 3 ? ' …' : '')])];
          })),
        ]),
        D.section('Materials', 'Materials', [
          { p: [p.materials_intro] },
          ...KIND_TABLE.filter(([k]) => p.materials.some((m) => m.kind === k)).flatMap(([k, label]) => [
            { h3: [label], id: label.replace(/ /g, '_') },
            D.table(['Item', 'Item level', 'Sells for', 'Made by'], p.materials.filter((m) => m.kind === k).map((m) => [
              D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...(m.new_in_forever ? [D.tag('New in Forever')] : [])]),
              D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
              D.cell(madeBy(m.item_id).length ? [madeBy(m.item_id).map((r) => r.name).join(', ')] : [m.source_note || '–']),
            ])),
          ]),
          { h3: ['Reagents from other professions'], id: 'Other_reagents' },
          { p: [p.other_reagents_intro] },
          D.table(['Reagent', 'Recipes using it'], [...otherReagents.entries()].sort((a, b) => b[1] - a[1]).map(([id, n]) => [D.cell(item(id)), D.cell([String(n)], 'num')])),
        ]),
        D.section('Camp', 'Camp features', [
          { p: ['WoW Forever lets players build a campsite. Each profession has camp features that need a Campfire nearby, and all of them share a 1 hour cooldown. See ', D.link('Camping'), ' for how camps work and every profession\'s features.'] },
          D.table(['Feature', 'Requires', 'Effect', 'Build cost', 'How to learn'], p.camp.map((c) => [
            D.cell([D.b(c.name)]), D.cell(D.val(c.required_skill), 'num'),
            D.cell(c.effect_note || c.effect ? [c.effect_note || c.effect] : [D.unknown()]),
            D.cell(c.build_reagents?.length ? D.join(c.build_reagents.map(counted)) : ['–']),
            D.cell([`${c.blueprint}: dropped by `, ...(c.blueprint_source ? [`${c.blueprint_source.npc}${c.blueprint_source.drop_chance_pct != null ? ` (${c.blueprint_source.drop_chance_pct}%)` : ''}`] : [D.unknown()])]),
          ])),
          p.camp_note && { p: [p.camp_note] },
        ]),
        p.other_items?.length && D.section('Other_items', 'Other items', [{ ul: p.other_items.map((o) => [D.ext(wowhead('item', o.item_id), o.name), `: ${o.note}`]) }]),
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
