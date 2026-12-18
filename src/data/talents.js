// The Talent calculator page, from research/talents/<class>.json (scripts/fetch-talents.js).
// Every class's three trees are rendered into the page as static HTML, one class shown at a time; the page script
// site/assets/talents.js does the rest in the browser: choosing a class and level, spending and refunding points,
// the tooltips and the shareable URL (?class=mage&level=60#build).
// Each class page (src/data/classes.js) shows the same calculator for its own class only, from calcFor().
const fs = require('fs');
const path = require('path');
const { ROOT, json } = require('./research');

const TITLE = 'Talent calculator';
const MIN_LEVEL = 10;
const MAX_LEVEL = 60;
const icon = (name) => (name && fs.existsSync(path.join(ROOT, 'site', 'assets', 'icons', name + '.jpg')) ? `/assets/icons/${name}.jpg` : '/assets/icons/inv_misc_questionmark.jpg');

function classTrees(entry) {
  const id = entry.name.toLowerCase();
  const file = path.join(ROOT, 'research', 'talents', `${id}.json`);
  if (!fs.existsSync(file)) return null;
  const data = json(`talents/${id}.json`);
  return {
    id,
    name: entry.name,
    icon: icon(entry.icon),
    source: data.source,
    trees: data.trees.map((t) => {
      // Talents in reading order (row, then column), so a build string lists them in a fixed order
      const talents = [...t.talents].sort((a, b) => a.row - b.row || a.col - b.col);
      const index = new Map(talents.map((x, i) => [x.name, i]));
      return {
        name: t.name,
        icon: icon(t.icon),
        rows: Math.max(...talents.map((x) => x.row)),
        talents: talents.map((x) => ({
          name: x.name, row: x.row, col: x.col, max: x.max, icon: icon(x.icon),
          requires: x.requires != null && index.has(x.requires) ? index.get(x.requires) : null,
          spell: x.spell || null,
          ranks: x.ranks,
        })),
        // Prerequisite arrows, drawn in the grid behind the talents
        arrows: talents.filter((x) => x.requires != null && index.has(x.requires)).map((x) => {
          const from = talents[index.get(x.requires)];
          return from.row === x.row
            ? { dir: 'right', row: x.row, from: from.col, to: x.col, target: index.get(x.name) }
            : { dir: 'down', col: x.col, from: from.row, to: x.row, target: index.get(x.name) };
        }),
      };
    }),
  };
}

// The levels in the calculator's Level select, highest first
function levels() {
  const out = [];
  for (let l = MAX_LEVEL; l >= MIN_LEVEL; l--) out.push(l);
  return out;
}

// The calculator for one class, as props for src/components/TalentCalc.vue (null when the class has no talent data).
// Class pages show it with `single`.
function calcFor(entry) {
  const trees = classTrees(entry);
  return trees && { classes: [trees], levels: levels(), minLevel: MIN_LEVEL };
}

function pages() {
  const classes = json('classes/index.json').classes.map(classTrees).filter(Boolean);
  return [{
    title: TITLE,
    component: require('../pages/TalentCalculator.vue'),
    props: { title: TITLE, tab: 'Tool', classes, levels: levels(), minLevel: MIN_LEVEL },
    scripts: ['/assets/talents.js'],
  }];
}

module.exports = { pages, TITLE, calcFor, MIN_LEVEL, MAX_LEVEL };
