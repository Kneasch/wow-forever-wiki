// The Riding page, from research/riding/riding.json (hand-written from fan guides, see its sources):
// the two riding tiers with their level, speed and cost, each race's riding trainer and mount vendor,
// the Paladin and Warlock class mounts, and the rules Forever changed. Not every mount in the game.
const fs = require('fs');
const path = require('path');
const { json, ROOT } = require('./research');
const { MAPS } = require('../lib/maps');
const D = require('../lib/doc');

const gold = (g) => `${g.toLocaleString('en-GB')}g`;
const iconSeg = (name) => (fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg')) ? [D.icon(name)] : []);

function pages() {
  const r = json('riding/riding.json');
  const zones = new Set(MAPS.zones.filter((z) => z.has_image).map((z) => z.name));
  // Zones with a map page are linked; the rest are plain text
  const zone = (name) => (zones.has(name) ? [D.link(name)] : [name]);
  const where = (v) => [...(v.place ? [v.place, ', '] : []), ...zone(v.zone), ...(v.coords ? [` (${v.coords})`] : [])];
  const [apprentice, journeyman] = r.tiers;

  const tierRows = r.tiers.map((t) => [
    D.cell([D.b(t.name)]), D.cell([String(t.level)], 'num'), D.cell([`${t.speed_pct}%`], 'num'),
    D.cell([gold(t.training_gold), ` (${gold(t.honored_gold)} at Honored)`]),
    D.cell([gold(t.mount_gold), '. ', t.mount_note]),
  ]);
  const raceRows = (faction) => r.races.filter((x) => x.faction === faction).map((x) => [
    D.cell([D.b(x.race), ...(x.new_in_forever ? [' ', D.tag('New in Forever')] : [])]),
    D.cell([x.family, ' (', x.skill, ')']),
    D.cell(x.trainer === x.vendor ? [x.trainer, ' (both)'] : [x.trainer, ' / ', x.vendor]),
    D.cell(where(x)),
    D.cell([x.mounts.join(', ')]),
  ]);
  const RACE_HEAD = ['Race', 'Mount (riding skill)', 'Trainer / vendor', 'Location', 'Mounts sold'];
  const extras = r.races.flatMap((x) => (x.extra_vendors || []).map((v) => [D.b(v.name), ` (${x.race}): `, ...where(v), `. Sells the ${v.sells}.`]));

  return [{
    title: 'Riding',
    component: require('../pages/Doc.vue'),
    props: {
      title: 'Riding', tab: 'Guide', toc: true,
      infobox: {
        name: 'Riding',
        image: { cls: 'item-icon', label: 'Riding icon', src: '/assets/icons/ability_mount_whitedirewolf.jpg' },
        rows: [
          { th: 'First mount', segs: [`Level ${apprentice.level}, ${apprentice.speed_pct}% speed`] },
          { th: 'Epic mount', segs: [`Level ${journeyman.level}, ${journeyman.speed_pct}% speed`] },
          { th: 'Total cost', segs: [`${gold(apprentice.training_gold + journeyman.training_gold + journeyman.mount_gold)} (first mount free)`] },
          { th: 'Discount', segs: ['10% at Honored'] },
          { th: 'Flying', segs: ['None'] },
        ],
      },
      intro: [
        { p: [D.b('Riding'), ` is the skill that lets a character use a mount. In WoW Forever you learn it from your race's riding trainer from level ${apprentice.level}, and the first mount is free.`] },
        { p: ['This page covers the riding levels, what they cost and the racial mount vendors. It is not a list of every mount in the game. Prices come from fan guides: Blizzard has published no official list, so check the trainer in game.'] },
      ],
      sections: [
        D.section('Riding_levels', 'Riding levels', [
          D.table(['Skill', 'Level', 'Speed', 'Training', 'Mounts'], tierRows),
          { p: ['Reaching an epic mount from nothing costs ', D.b(gold(apprentice.training_gold + journeyman.training_gold + journeyman.mount_gold)), ` (${gold(apprentice.training_gold)} + ${gold(journeyman.training_gold)} + one ${gold(journeyman.mount_gold)} mount), or about 10% less at Honored.`] },
        ]),
        D.section('Rules', 'How riding works in Forever', [{ ul: r.rules.map((x) => [x]) }]),
        D.section('Alliance', 'Alliance trainers and vendors', [D.table(RACE_HEAD, raceRows('Alliance'))]),
        D.section('Horde', 'Horde trainers and vendors', [D.table(RACE_HEAD, raceRows('Horde'))]),
        D.section('Skyborne', 'Skyborne trainer and vendor', [
          { p: ['The Skyborne are new in Forever and ride galestriders.'] },
          D.table(RACE_HEAD, raceRows('Both')),
        ]),
        extras.length && D.section('Other_vendors', 'Other vendors', [{ ul: extras }]),
        D.section('Class_mounts', 'Class mounts', [
          { p: [D.link('Paladin'), 's and ', D.link('Warlock'), 's get their mounts from class quests instead of a vendor, and the quests teach the riding skill too.'] },
          D.table(['Class', 'Level', 'Mount', 'How'], r.class_mounts.map((m) => [
            D.cell([D.link(m.class)]), D.cell([String(m.level)], 'num'), D.cell([...iconSeg(m.icon), m.mount]), D.cell([m.how]),
          ])),
        ]),
        D.section('Conflicts', 'Where the sources disagree', [{ ul: r.conflicts.map((x) => [x]) }]),
        D.section('Sources', 'Sources', [{ ul: r.sources.map((s) => [D.ext(s.url, s.name)]) }]),
      ].filter(Boolean),
    },
  }];
}

module.exports = { pages };
