// Skinning additions to the pages src/data/professions.js builds from research/professions/skinning.json.
// Skinning has no nodes: the skill needed depends on the creature's level. So instead of the node table this adds
//   - "Skinning by creature level": the skill formula, the skill brackets from fan guides (zones, beast families,
//     materials) and example creatures per bracket, each confirmed on Wowhead (level, family, main zone)
//   - leather, hide and scale tables in Materials (professions.js only draws the kinds it knows)
//   - Trainers and Changes in Forever sections
//   - a "Skinned from" section on each material page, listing the brackets that give it
// extend(p, pages) changes the page models in place and returns them.
const fs = require('fs');
const path = require('path');
const { ROOT } = require('../research');
const { wowhead } = require('../../lib/wiki');
const { MAPS, hasImage, zonePageFor } = require('../../lib/maps');
const D = require('../../lib/doc');

const iconSeg = (name) => (name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg')) ? [D.icon(name)] : []);
const zoneByName = new Map(MAPS.zones.filter((z) => hasImage(z)).map((z) => [z.name, z.name]));
// A zone named in a guide, linked when the wiki has a page for it ("The Riverglades" is "Riverglades" on the map)
const zoneName = (name) => {
  const page = zoneByName.get(name) || zoneByName.get(name.replace(/^The /, ''));
  return page ? [D.link(page, null, name)] : [name];
};
// Classic formula, as warcraft.wiki.gg gives it for Forever: 1 up to level 10, (level - 10) x 10 to 20, level x 5 after
const skillFor = (level) => (level <= 10 ? 1 : level <= 20 ? (level - 10) * 10 : level * 5);
const KIND_HEAD = { leather: 'Leather', hide: 'Hides', scale: 'Scales' };

function extend(p, pages) {
  const P = p.profession;
  const mat = new Map(p.materials.map((m) => [m.item_id, m]));
  const creature = new Map((p.creatures || []).map((c) => [c.npc_id, c]));
  const matLink = (id) => {
    const m = mat.get(id);
    return m ? [...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common'))] : [`item ${id}`];
  };
  const tags = (m) => [...(m.new_in_forever ? [D.tag('New in Forever')] : []), ...(m.scarce ? [D.tag('Scarce')] : [])];
  const range = (b) => `${b.skill_from}–${b.skill_to}`;
  const zonesOf = (b) => {
    const parts = [
      ...(b.zones_both.length ? [D.join(b.zones_both.map(zoneName))] : []),
      ...(b.zones_horde.length ? [['Horde: ', ...D.join(b.zones_horde.map(zoneName))]] : []),
      ...(b.zones_alliance.length ? [['Alliance: ', ...D.join(b.zones_alliance.map(zoneName))]] : []),
    ];
    return D.join(parts, '; ');
  };
  const levels = (c) => (c.level_min === c.level_max ? String(c.level_min) : `${c.level_min}–${c.level_max}`);
  const skills = (c) => {
    const a = skillFor(c.level_min), z = skillFor(c.level_max);
    return a === z ? String(a) : `${a}–${z}`;
  };
  const creatureZone = (c) => (c.zone == null ? [D.unknown()] : zonePageFor(c.zone_id) ? [D.link(zonePageFor(c.zone_id))] : [c.zone]);
  const creatureTable = (ids) => D.table(['Creature', 'Level', 'Skill needed', 'Type (family)', 'Main zone (spawn points)'], ids.map((id) => creature.get(id)).filter((c) => c?.name).map((c) => [
    D.cell([D.ext(wowhead('npc', c.npc_id), c.name)]), D.cell([levels(c)], 'num'), D.cell([skills(c)], 'num'),
    D.cell([`${c.type}${c.family && c.family !== c.type ? ` (${c.family})` : ''}`]),
    D.cell([...creatureZone(c), ...(c.spawn_count ? [` (${c.spawn_count})`] : [])]),
  ]));

  // ----- Profession page -----
  const page = pages.find((x) => x.title === P);
  const props = page.props;
  const row = props.infobox.rows.find((r) => r.th === 'Nodes');
  if (row) Object.assign(row, { th: 'Example creatures', segs: [String(creature.size)] });

  const f = p.skill_formula;
  const levelSection = D.section('By_creature_level', 'Skinning by creature level', [
    { p: [`There are no ${P.toLowerCase()} nodes. Any skinnable creature can be skinned after it has been looted: mostly beasts, plus some dragonkin, demons and humanoids such as yetis and owlbeasts. ${f.note}`] },
    D.table(['Creature level', 'Skill needed'], f.rule.map((r) => [D.cell([r.levels]), D.cell([r.skill])])),
    { p: [p.skill_up_rule] },
    { h3: ['Skill brackets'], id: 'Skill_brackets' },
    { p: [D.i('From fan guides.'), ' ', p.skill_brackets_basis] },
    D.table(['Skill', 'Creature levels', 'Zones', 'Beasts', 'Materials'], p.skill_brackets.map((b) => [
      D.cell([D.b(range(b))]), D.cell([b.creature_levels], 'num'), D.cell(zonesOf(b)), D.cell([b.beasts]),
      D.cell(D.join(b.materials.map((id) => [...matLink(id), ...(mat.get(id) ? tags(mat.get(id)) : [])]))),
    ])),
    { h3: ['Example creatures'], id: 'Example_creatures' },
    { p: ['Creatures in each bracket, with the level, type and main zone from their Wowhead tooltips. The skill needed is worked out from the formula above. Wowhead lists only the zone where each creature spawns most.'] },
    ...p.skill_brackets.flatMap((b) => [
      { p: [D.b(`Skill ${range(b)}`), ` (creature levels ${b.creature_levels})${b.note ? `. ${b.note}` : ''}`] },
      creatureTable(b.creatures),
    ]),
  ]);
  const i = props.sections.findIndex((s) => s.id === 'Nodes');
  props.sections.splice(i, 1, levelSection);

  const training = props.sections.find((s) => s.id === 'Training');
  training.blocks.push(
    { h3: ['Trainers'], id: 'Trainers' },
    { p: [D.i('From fan guides.'), ' Apprentice trainers teach only the first rank; city trainers teach every rank. Their NPC IDs and exact locations have not been confirmed on Wowhead.'] },
    D.table(['Trainer', 'Where', 'Faction', 'Ranks'], p.trainers.map((t) => [
      D.cell([D.b(t.name)]), D.cell(zoneName(t.where)), D.cell([t.faction === 'both' ? 'Both' : t.faction]), D.cell([t.ranks]),
    ])),
  );

  const materials = props.sections.find((s) => s.id === 'Materials');
  const kinds = Object.keys(KIND_HEAD).filter((k) => p.materials.some((m) => m.kind === k));
  const bracketsOf = (id) => p.skill_brackets.filter((b) => b.materials.includes(id));
  materials.blocks.unshift(
    { p: ['The Skinning brackets column gives the skill brackets that guides say give each material (for the scarce Pristine materials, the bracket that matches their item level). Notes on each material\'s page give its Classic source where it is a specialised one.'] },
    ...kinds.flatMap((k) => [
      { h3: [KIND_HEAD[k]], id: KIND_HEAD[k] },
      D.table(['Item', 'Item level', 'Sells for', 'Skinning brackets'], p.materials.filter((m) => m.kind === k).map((m) => [
        D.cell([...iconSeg(m.icon), D.link(m.name, 'q-' + (m.quality || 'common')), ...tags(m)]),
        D.cell(D.val(m.item_level), 'num'), D.cell(D.val(m.sell_price)),
        D.cell(bracketsOf(m.item_id).length ? [bracketsOf(m.item_id).map(range).join(', ')] : ['See notes']),
      ])),
    ]),
  );

  const camp = props.sections.findIndex((s) => s.id === 'Camp');
  props.sections.splice(camp + 1, 0, D.section('Forever_changes', 'Changes in Forever', [{ ul: p.forever_changes.map((c) => [c]) }]));

  // ----- Material pages -----
  for (const m of p.materials) {
    const mp = pages.find((x) => x.title === m.name);
    const bs = bracketsOf(m.item_id);
    if (!mp) continue;
    // "It is gathered with Skinning." before the material's note, if it has one
    const intro = mp.props.intro[0].p;
    intro.splice(m.note ? intro.length - 1 : intro.length, 0, 'It is gathered with ', D.link(P), '.');
    mp.props.sections.unshift(D.section('Skinned_from', 'Skinned from', [
      bs.length
        ? { p: [D.i('From fan guides.'), ` Fan guides list ${m.name} for these ${P} brackets${m.scarce ? ' (for a scarce material, the bracket that matches its item level)' : ''}. Which creatures give it is not on Wowhead's tooltip data.`] }
        : { p: [`Its source is not part of the guides' ${P} brackets; see the note above.`] },
      bs.length && D.table(['Skill', 'Creature levels', 'Zones', 'Beasts'], bs.map((b) => [
        D.cell([D.link(P, null, range(b))]), D.cell([b.creature_levels], 'num'), D.cell(zonesOf(b)), D.cell([b.beasts]),
      ])),
    ]));
    mp.props.toc = mp.props.sections.length > 1;
  }
  return pages;
}

module.exports = { extend };
