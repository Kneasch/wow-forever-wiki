// Class pages from research/classes/*.json:
//   Classes   hub listing every class (research/classes/index.json), a page model for src/pages/Doc.vue;
//             classes without a research file are not written yet
//   <Class>   e.g. Warlock, laid out like the main page (src/pages/ClassPage.vue): a banner, tiles that jump to each
//             section, then boxes: an overview, the class's talent calculator (src/data/talents.js), every ability by
//             the level it is first learned with talent abilities marked, the talent abilities by tree, best in slot
//             gear by spec and level (src/data/gear.js), and what Forever changed
// Spell data comes from scripts/fetch-classes.js (Wowhead Forever tooltip API) plus hand-written fields
// (tab, talent row, notes). See research/classes/README.md.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('./research');
const { wowhead, plural } = require('../lib/wiki');
const D = require('../lib/doc');
const { patchSection } = require('./patch-notes');
const { gearSection } = require('./gear');
const talentCalc = require('./talents');

const Doc = () => require('../pages/Doc.vue');
const iconExists = (name) => !!name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg'));
const iconSeg = (name) => (iconExists(name) ? [D.icon(name)] : []);
const iconSrc = (name) => (iconExists(name) ? `/assets/icons/${name}.jpg` : null);
const newTag = (a) => (a.new_in_forever ? [D.tag('New in Forever')] : []);
// The ability's name with its icon, linked to its Wowhead Forever spell
const spellSegs = (a) => [...iconSeg(a.icon), D.ext(wowhead('spell', a.spell_id), a.name), ...newTag(a)];
// Abilities with no known level go last
const byLevel = (a, b) => (a.level ?? Infinity) - (b.level ?? Infinity) || a.name.localeCompare(b.name);
const levelSegs = (a) => D.val(a.level);
const ROW_WORD = (row) => `row ${row}`;
// A talent ability is listed at its row's level. When Wowhead's tooltip gives a different real level (not 1, and not a
// stray single-digit value), say so, since either source can be out of date.
// Not when spell_id is a later rank (later_rank: the first rank is missing from Wowhead), or the note already says it.
const tooltipLevel = (a) => (a.talent && a.tooltip_level >= 10 && a.tooltip_level !== a.level && !a.later_rank
  && !(a.note || '').includes(`level ${a.tooltip_level}`)
  ? [' ', D.unknown(`Wowhead's tooltip says level ${a.tooltip_level}.`)] : []);

function classPage(c, idx) {
  const C = c.class;
  const abilities = [...c.abilities].sort(byLevel);
  const talents = abilities.filter((a) => a.talent);
  const levels = [...new Set(abilities.map((a) => a.level).filter((l) => l != null))];
  const changes = c.changes || [], conflicts = c.conflicts || [], gaps = c.gaps || [], sources = c.sources || [];
  const howLearned = (a) => (a.talent
    ? D.cell([D.b('Talent'), ` (${a.talent.tree}, ${ROW_WORD(a.talent.row)})`], 'talent')
    : D.cell(['Trainer']));
  const castLine = (a) => [a.cost, a.cast, a.cooldown, a.reagent && `Reagent: ${a.reagent}`].filter(Boolean).join(' · ');

  const calc = talentCalc.calcFor({ name: C, icon: idx.icon });
  const talentCount = calc ? calc.classes[0].trees.reduce((n, t) => n + t.talents.length, 0) : 0;
  const gear = gearSection(C);
  const patches = patchSection(C);
  const specCount = gear ? gear.blocks.find((bl) => bl.gear).gear.specs.length : 0;
  const allClasses = json('classes/index.json').classes;

  // A box is a section of the page: { id, label, blocks | calc | classes, more? } (src/components/ClassBox.vue)
  const overview = D.section('Overview', 'Overview', [
    { p: [D.b(C), ' is a ', D.link('Classes', null, 'class'), ` in WoW Forever. ${c.summary}`] },
    { p: ['This page lists the abilities a ', C, ' gets and the level each is first available at; abilities that come from the talent trees rather than a class trainer are marked ', D.b('Talent'), '. Plan a build with the ', D.link(C, null, 'talent calculator', 'Talent_calculator'), ', and see the ', D.link(C, null, 'best in slot gear', 'Best_in_slot_gear'), ' for each spec every five levels, with where each item drops or how it is made.'] },
  ]);
  const glance = D.section('At_a_glance', 'At a glance', [
    { ul: [
      [D.b('Role: '), idx.role],
      [D.b('Talent trees: '), ...D.join(c.trees.map((t) => [...iconSeg(t.icon), t.name]))],
      [D.b('Abilities: '), `${abilities.length}, of which ${plural(talents.length, 'is a talent', 'are talents')}`],
      [D.b('First ability: '), ...(levels.length ? [`level ${levels[0]}`] : [D.unknown()])],
      [D.b('Last new ability: '), ...(levels.length ? [`level ${levels[levels.length - 1]}`] : [D.unknown()])],
    ] },
  ]);
  const changesBox = changes.length && D.section('Changes', 'Changes in Forever', [{ ul: changes.map((x) => [x]) }]);
  const calcBox = calc && {
    id: 'Talent_calculator', label: 'Talent calculator', calc: true,
    blocks: [
      { p: [`Plan a ${C} talent build: pick your level, then spend your points. You get one talent point at level ${talentCalc.MIN_LEVEL} and one more every level after, ${talentCalc.MAX_LEVEL - talentCalc.MIN_LEVEL + 1} at level ${talentCalc.MAX_LEVEL}. Each row of a tree opens after 5 more points in that tree, and a talent with an arrow into it needs the talent the arrow comes from at full rank.`] },
      { p: ['Click a talent to add a point; right-click or Shift-click it to take one off. On a touch screen, turn on ', D.i('Remove points'), ' to take points off. The address bar keeps your build, so you can bookmark or share it.'] },
    ],
    more: { to: talentCalc.TITLE, text: 'Compare with another class in the talent calculator…' },
  };
  const abilitiesBox = D.section('Abilities_by_level', 'Abilities by level', [
    { p: [`Each ability is listed once, at the level its first rank is learned. Later ranks are trained as you level and are not listed. Talent abilities are listed at the first level their talent row can be reached.`] },
    D.table(['Level', 'Ability', 'Tree', 'Learned from', 'Description'], abilities.map((a) => [
      D.cell(levelSegs(a), 'num'),
      D.cell(spellSegs(a)),
      D.cell([a.tab]),
      howLearned(a),
      D.cell([a.summary || '', ...(a.note ? [' ', D.b('Note:'), ` ${a.note}`] : []), ...tooltipLevel(a)]),
    ])),
  ]);
  const talentBox = D.section('Talent_abilities', 'Abilities from talents', [
    { p: [`These abilities are not taught by a trainer: they are learned by spending talent points. ${c.talent_levels_note}`] },
    D.table(['Tree', 'Row', 'Level', 'Ability', 'Cost and cast'], [...talents]
      .sort((a, b) => a.talent.tree.localeCompare(b.talent.tree) || a.talent.row - b.talent.row)
      .map((a) => [
        D.cell([...iconSeg(c.trees.find((t) => t.name === a.talent.tree)?.icon), a.talent.tree]),
        D.cell([String(a.talent.row)], 'num'),
        D.cell([...levelSegs(a), ...(tooltipLevel(a).length ? [' ', D.unknown(`(${a.tooltip_level}?)`)] : [])], 'num'),
        D.cell(spellSegs(a)),
        D.cell([castLine(a) || '–']),
      ])),
    (c.passive_talents || []).length && { p: ['Passive talents are not abilities and are left out of the tables, apart from these new ones:'] },
    (c.passive_talents || []).length && { ul: c.passive_talents.map((t) => [...spellSegs(t), ` (${t.tree}, ${ROW_WORD(t.row)}, level ${t.level}): ${t.note}`]) },
  ]);
  const notesBox = D.section('Research_notes', 'Research notes', [
    ...(conflicts.length ? [{ p: ['Where sources disagree:'] }, { ul: conflicts.map((x) => [x]) }] : [{ p: ['No sources disagreed.'] }]),
    ...(gaps.length ? [{ p: ['Not researched yet:'] }, { ul: gaps.map((g) => [g]) }] : []),
  ]);
  const sourcesBox = sources.length && D.section('Sources', 'Sources', [{ ul: sources.map((x) => [D.ext(x.url, x.name), ...(x.used_for ? [` – ${x.used_for}`] : [])]) }]);
  const othersBox = {
    id: 'Other_classes', label: 'Other classes',
    classes: allClasses.map((x) => ({ name: x.name, icon: iconSrc(x.icon), current: x.name === C })),
    more: { to: 'Classes', text: 'All classes…' },
  };

  // Tiles under the banner, one per section, as on the main page
  // an ability's icon that is not already a talent tree's (the calculator's tile has the first tree's)
  const treeIcons = new Set(c.trees.map((t) => t.icon));
  const firstIcon = (list) => list.map((a) => a.icon).find((i) => iconExists(i) && !treeIcons.has(i));
  const portals = [
    calc && { label: 'Talent calculator', href: '#Talent_calculator', icon: iconSrc(c.trees[0]?.icon), note: `${talentCount} talents in 3 trees` },
    { label: 'Abilities', href: '#Abilities_by_level', icon: iconSrc(firstIcon(abilities.filter((a) => !a.talent))), note: plural(abilities.length, 'ability', 'abilities') },
    talents.length && { label: 'Talent abilities', href: '#Talent_abilities', icon: iconSrc(firstIcon(talents)), note: `${talents.length} from talents` },
    gear && { label: 'Best in slot gear', href: '#Best_in_slot_gear', icon: iconSrc('inv_chest_plate06'), note: `${plural(specCount, 'spec')}, every 5 levels` },
    changesBox && { label: 'Changes in Forever', href: '#Changes', icon: iconSrc('spell_holy_innerfire'), note: plural(changes.length, 'change') },
    patches && { label: 'Patch changes', href: '#Patch_changes', icon: iconSrc('inv_scroll_03'), note: 'From the patch notes' },
    { label: 'Research notes', href: '#Research_notes', icon: iconSrc('inv_misc_note_01'), note: gaps.length ? `${plural(gaps.length, 'open question')}` : 'Sources and gaps' },
    { label: 'All classes', to: 'Classes', icon: iconSrc('inv_misc_book_07'), note: `${allClasses.length} classes` },
  ].filter(Boolean);

  return {
    title: C,
    component: require('../pages/ClassPage.vue'),
    scripts: [...(calc ? ['/assets/talents.js'] : []), ...(gear ? ['/assets/gear.js'] : [])],
    props: {
      title: C, tab: 'Class',
      banner: {
        icon: iconSrc(c.icon),
        sub: [idx.summary, ' ', D.b('Role:'), ` ${idx.role}.`],
        stats: [
          { value: String(abilities.length), label: 'abilities' },
          { value: String(talents.length), label: 'from talents' },
          ...(calc ? [{ value: String(talentCount), label: 'talents' }] : []),
          ...(levels.length ? [{ value: `${levels[0]}–${levels[levels.length - 1]}`, label: 'ability levels' }] : []),
        ],
      },
      portals,
      rows: [
        { main: [overview, changesBox].filter(Boolean), side: [glance, othersBox] },
        calcBox && { wide: calcBox },
        { wide: abilitiesBox },
        talents.length && { wide: talentBox },
        gear && { wide: gear },
        patches
          ? { main: [notesBox, sourcesBox].filter(Boolean), side: [patches] }
          : { main: [notesBox], side: [sourcesBox].filter(Boolean) },
      ].filter(Boolean),
      calc,
    },
  };
}

function hub(index, written) {
  return {
    title: 'Classes',
    component: Doc(),
    props: {
      title: 'Classes', tab: 'Guide',
      intro: [{ p: [D.b('Classes'), ' decide which abilities, armour and roles a character has. WoW Forever has the nine classes of Classic. Each class page lists its abilities by the level they are learned, with the ones that come from talents marked, the best in slot gear for each spec every five levels, and has a talent calculator for that class.'] }, { p: ['To compare classes, use the ', D.link('Talent calculator'), '.'] }],
      sections: [D.section('List', 'List of classes', [
        D.table(['Class', 'Role', 'Summary'], index.classes.map((x) => [
          D.cell([...iconSeg(x.icon), ...(written.has(x.name) ? [D.link(x.name)] : [x.name, ' ', D.unknown('(page not written yet)')])]),
          D.cell([x.role]),
          D.cell([x.summary]),
        ])),
      ])],
    },
  };
}

function pages() {
  const index = json('classes/index.json');
  const written = index.classes.filter((x) => x.file);
  return [hub(index, new Set(written.map((x) => x.name))), ...written.map((x) => classPage(json(`classes/${x.file}`), x))];
}

module.exports = { pages };
